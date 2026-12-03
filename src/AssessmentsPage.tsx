import { useEffect, useState, type FormEvent } from 'react'
import type { SessionUser } from './mockData'
import { supabase } from './lib/supabase'
import { exportToCsv } from './services/buddyExport'
import { academicSubjectTotals, defaultGradeBands, downloadReportCardPdf, downloadTranscriptPdf, gradeFor, parseMarksCsv, summarizeResults, summarizeTerms, type AcademicHistory, type GradeBand } from './services/assessmentTools'
import './AssessmentsPage.css'

type Exam = { id: string; yearId: string; yearLabel?: string; campusId: string; className: string; section: string; subject: string; title: string; term: string; date: string; maximumScore: number; publishedAt: string | null; authorId: string; studentScore: number | null; studentAbsent: boolean | null; studentFeedback: string | null }
type Section = { campusId: string; className: string; section: string; active?: boolean }
type StudentMark = { studentId: string; studentCode: string; name: string; score: number | null; absent: boolean | null; feedback: string | null }
type Draft = { score: string; absent: boolean; feedback: string }
type Audit = { id: string; action: string; actorName: string; createdAt: string; details: { title: string; subject: string; class: string; section: string; marksRemoved: number } }
const blank = { id: '', sectionKey: '', subject: '', title: '', term: 'General', date: new Date().toISOString().slice(0, 10), maximum: '100' }

export default function AssessmentsPage({ mode = 'staff', user, identity }: Readonly<{ mode?: 'staff' | 'student' | 'parent'; user?: SessionUser; identity?: { name: string; studentId: string; school: string; className: string; section: string } }>) {
  const staff = mode === 'staff'
  const canWrite = staff && (user?.role === 'admin' || user?.role === 'teacher')
  const [exams, setExams] = useState<Exam[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [subjects, setSubjects] = useState<string[]>([])
  const [form, setForm] = useState(blank)
  const [selected, setSelected] = useState('')
  const [examQuery, setExamQuery] = useState('')
  const [examClass, setExamClass] = useState('')
  const [examStatus, setExamStatus] = useState('all')
  const [roster, setRoster] = useState<StudentMark[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [gradeBands, setGradeBands] = useState<GradeBand[]>(defaultGradeBands)
  const [history, setHistory] = useState<AcademicHistory | null>(null)
  const [gradeEditor, setGradeEditor] = useState('')
  const [migrationReady, setMigrationReady] = useState<boolean | null>(null)
  const [audit, setAudit] = useState<Audit[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  useEffect(() => {
    if (staff || !supabase) return
    let active = true
    void (supabase as any).rpc('student_academic_history').then(({ data, error: failure }: { data: AcademicHistory | null; error: Error | null }) => {
      if (active && !failure) setHistory(data)
    })
    return () => { active = false }
  }, [staff, refresh])
  const teacherSections = new Map<string, Section>()
  if (user?.role === 'teacher') for (const item of [...user.teacherAssignments, ...(user.subjectAssignments ?? [])]) if (item.active) {
    const row = { campusId: item.campus_id, className: item.class_name, section: item.section }
    teacherSections.set(`${row.campusId}|${row.className}|${row.section}`, row)
  }
  const availableSections = user?.role === 'teacher' ? [...teacherSections.values()] : sections
  const section = availableSections.find((item) => JSON.stringify(item) === form.sectionKey)
  const exam = exams.find((item) => item.id === selected)
  const examClasses = [...new Set(exams.map((item) => `${item.className}-${item.section}`))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const filteredExams = exams.filter((item) => (!examClass || `${item.className}-${item.section}` === examClass)
    && (examStatus === 'all' || (examStatus === 'published' ? !!item.publishedAt : !item.publishedAt))
    && (!examQuery || `${item.title} ${item.subject} ${item.term} ${item.className}-${item.section}`.toLowerCase().includes(examQuery.trim().toLowerCase())))
  const canEditExam = canWrite && exam && !exam.publishedAt && (user?.role === 'admin' || exam.authorId === user?.authUserId)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void (supabase as any).rpc('list_assessments').then(({ data, error: failure }: { data: Exam[] | null; error: Error | null }) => {
      if (!active) return
      if (failure) setError(failure.message)
      else { setExams((data ?? []).map((item) => ({ ...item, term: item.term ?? 'General' }))); setError('') }
    })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (!supabase || user?.role !== 'admin') return
    let active = true
    void (supabase as any).rpc('assessment_audit_history', { target_limit: 20 }).then(({ data, error: failure }: { data: Audit[] | null; error: Error | null }) => {
      if (active && !failure) setAudit(data ?? [])
    })
    return () => { active = false }
  }, [user?.role, refresh])

  useEffect(() => {
    if (!supabase) return
    let active = true
    void (supabase as any).rpc('school_grade_scale').then(({ data, error: failure }: { data: GradeBand[] | null; error: Error | null }) => {
      if (!active) return
      if (failure) { if ((failure as Error & { code?: string }).code === 'PGRST202') setMigrationReady(false); else setError(failure.message) }
      else {
        setMigrationReady(true)
        const bands = data?.length ? data : defaultGradeBands
        setGradeBands(bands)
        setGradeEditor(bands.map((item) => `${item.minimum},${item.grade}`).join('\n'))
      }
    })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (!staff || !supabase || !user) return
    if (user.role === 'teacher') {
      const assigned = [...new Set((user.subjectAssignments ?? []).filter((item) => item.active).map((item) => item.subject_name))]
      void (supabase as any).rpc('school_subject_names').then(({ data }: { data: string[] | null }) => setSubjects(data ?? assigned))
    } else {
      void (supabase as any).rpc('school_setup_snapshot').then(({ data, error: failure }: { data: { sections: Section[]; subjects: Array<{ name: string; active: boolean }> } | null; error: Error | null }) => {
        if (failure || !data) { setError(failure?.message ?? 'Could not load school setup.'); return }
        setSections(data.sections.filter((item) => item.active)); setSubjects(data.subjects.filter((item) => item.active).map((item) => item.name))
      })
    }
  }, [staff, user])

  useEffect(() => {
    if (!selected || !supabase || !staff) return
    let active = true
    void (supabase as any).rpc('assessment_roster', { target_id: selected }).then(({ data, error: failure }: { data: StudentMark[] | null; error: Error | null }) => {
      if (!active) return
      if (failure) setError(failure.message)
      else { const rows = data ?? []; setRoster(rows); setDrafts(Object.fromEntries(rows.map((row) => [row.studentId, { score: row.score === null ? '' : String(row.score), absent: !!row.absent, feedback: row.feedback ?? '' }])) ) }
    })
    return () => { active = false }
  }, [selected, refresh, staff])

  async function saveExam(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !section) return
    setBusy(true); setError(''); setNotice('')
    const args = { target_id: form.id || null, target_campus: section.campusId, target_class: section.className, target_section: section.section, target_subject: form.subject, target_title: form.title.trim(), target_date: form.date, target_maximum: Number(form.maximum) }
    const { data, error: failure } = migrationReady === false
      ? await (supabase as any).rpc('save_assessment', args)
      : await (supabase as any).rpc('save_assessment_with_term', { ...args, target_term: form.term.trim() })
    if (failure) setError(failure.message)
    else { setNotice('Assessment saved as draft.'); setSelected(data); setForm(blank); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function saveMark(studentId: string) {
    if (!supabase || !exam) return
    const draft = drafts[studentId]
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc('save_assessment_mark', { target_id: exam.id, target_student: studentId, target_score: draft.absent ? null : Number(draft.score), target_absent: draft.absent, target_feedback: draft.feedback })
    if (failure) setError(failure.message)
    else { setNotice('Mark saved.'); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function publish() {
    if (!supabase || !exam) return
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc('publish_assessment', { target_id: exam.id, target_publish: !exam.publishedAt })
    if (failure) setError(failure.message)
    else { setNotice(exam.publishedAt ? 'Assessment returned to draft.' : 'Results published to student and parent portals.'); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function removeDraft() {
    if (!supabase || !exam || exam.publishedAt || !window.confirm(`Remove draft "${exam.title}" and its marks? This action is recorded in the audit log.`)) return
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc('remove_draft_assessment', { target_id: exam.id })
    if (failure) setError(failure.message)
    else { setNotice('Draft assessment removed and audited.'); setSelected(''); setRoster([]); setForm(blank); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function saveBulk(rows: Array<{ studentId: string; score: number | null; absent: boolean; feedback: string }>) {
    if (!supabase || !exam || !rows.length) return
    setBusy(true); setError(''); setNotice('')
    const { data, error: failure } = await (supabase as any).rpc('save_assessment_marks_bulk', { target_id: exam.id, target_marks: rows })
    if (failure) setError(failure.message)
    else { setNotice(`${data} marks saved together.`); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function importMarks(file: File) {
    try {
      const rows = parseMarksCsv(await file.text())
      const headers = rows[0]?.map((item) => item.toLowerCase()) ?? []
      const scoreIndex = headers.indexOf('score')
      const absentIndex = headers.indexOf('absent')
      const feedbackIndex = headers.indexOf('feedback')
      if (rows.length < 2 || headers[0] !== 'student id' || scoreIndex < 0 || absentIndex < 0) throw new Error('Use CSV columns: Student ID, Score, Absent, Feedback.')
      const byCode = new Map(roster.map((item) => [item.studentCode.toLowerCase(), item]))
      const seen = new Set<string>()
      const prepared = rows.slice(1).map((cells, index) => {
        const code = cells[0]?.toLowerCase()
        const student = byCode.get(code)
        if (!student || seen.has(code)) throw new Error(`CSV row ${index + 2}: unknown or duplicate student ID.`)
        seen.add(code)
        const absentValue = cells[absentIndex] ?? ''
        const scoreValue = cells[scoreIndex] ?? ''
        if (!/^(yes|true|1|no|false|0)?$/i.test(absentValue)) throw new Error(`CSV row ${index + 2}: absent must be Yes or No.`)
        const absent = /^(yes|true|1)$/i.test(absentValue)
        const score = absent ? null : Number(scoreValue)
        if ((!absent && (scoreValue === '' || !Number.isFinite(score) || score! < 0 || score! > (exam?.maximumScore ?? 0))) || (absent && !!scoreValue)) throw new Error(`CSV row ${index + 2}: invalid score or absent value.`)
        return { studentId: student.studentId, score, absent, feedback: feedbackIndex >= 0 ? cells[feedbackIndex] ?? '' : '' }
      })
      if (prepared.length > 200) throw new Error('Import up to 200 students per file.')
      await saveBulk(prepared)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not import marks.') }
  }
  async function saveGrades() {
    if (!supabase) return
    try {
      const bands = gradeEditor.split(/\r?\n/).filter((line) => line.trim()).map((line) => {
        const match = line.trim().match(/^(\d{1,3})\s*,\s*(\S.{0,11})$/)
        if (!match) throw new Error('Enter one grade per line as minimum percentage,grade (for example 80,A).')
        return { minimum: Number(match[1]), grade: match[2].trim() }
      })
      setBusy(true); setError(''); setNotice('')
      const { error: failure } = await (supabase as any).rpc('save_school_grade_scale', { target_bands: bands })
      if (failure) setError(failure.message)
      else { setNotice('School grade scale saved.'); setRefresh((n) => n + 1) }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Invalid grade scale.') }
    finally { setBusy(false) }
  }
  const report = exams.filter((item) => item.publishedAt).map((item) => ({ ...item, percent: item.studentScore === null ? null : Math.round(100 * Number(item.studentScore) / Number(item.maximumScore)) }))
  const reportGroups = summarizeResults(report, gradeBands)
  const termTotals = summarizeTerms(reportGroups, gradeBands)
  return <section className={staff ? 'dashboard-page assessments-page' : 'assessments-page'}>
    <header className="panel-header"><h1>{staff ? 'Exams & Gradebook' : 'Report Card'}</h1><p className="student-muted">{staff ? 'Record marks, then publish results to students and parents.' : 'Published exam results from your school.'}</p></header>
    {error && <p className="communication-feedback error" role="alert">{error}</p>}{notice && <p className="communication-feedback success" role="status">{notice}</p>}
    {migrationReady === false && <p className="communication-feedback" role="status">Database migration 085 is pending. Existing assessments remain available; bulk marks, draft removal, and grading setup will appear after the migration.</p>}
    {canWrite && <form className="panel-card assessments-form" onSubmit={(event) => void saveExam(event)}><h2>{form.id ? 'Edit assessment' : 'Create assessment'}</h2>
      <label>Class / section<select required value={form.sectionKey} onChange={(event) => setForm({ ...form, sectionKey: event.target.value })}><option value="">Select class</option>{availableSections.map((item) => <option key={JSON.stringify(item)} value={JSON.stringify(item)}>{item.className}-{item.section}</option>)}</select></label>
      <label>Subject<select required value={form.subject} onChange={(event) => setForm({ ...form, subject: event.target.value })}><option value="">Select subject</option>{subjects.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Title<input required maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Midterm Mathematics" /></label>
      {migrationReady && <label>Term<input required maxLength={40} list="assessment-terms" value={form.term} onChange={(event) => setForm({ ...form, term: event.target.value })} /><datalist id="assessment-terms"><option value="Term 1" /><option value="Term 2" /><option value="Term 3" /><option value="Annual" /></datalist></label>}
      <label>Exam date<input required type="date" value={form.date} onChange={(event) => setForm({ ...form, date: event.target.value })} /></label>
      <label>Maximum score<input required type="number" min="1" max="10000" step="0.01" value={form.maximum} onChange={(event) => setForm({ ...form, maximum: event.target.value })} /></label>
      <button className="primary-button" disabled={busy || migrationReady === null}>Save draft</button>{form.id && <button type="button" className="secondary-button" onClick={() => setForm(blank)}>Cancel edit</button>}
    </form>}
    {staff ? <><section className="panel-card"><div className="assessments-heading"><h2>Assessments</h2><span className="student-muted">{filteredExams.length} of {exams.length}</span></div><div className="assessments-filters"><label>Search<input type="search" value={examQuery} onChange={(event) => setExamQuery(event.target.value)} placeholder="Exam, subject, term…" /></label><label>Class<select value={examClass} onChange={(event) => setExamClass(event.target.value)}><option value="">All classes</option>{examClasses.map((item) => <option key={item}>{item}</option>)}</select></label><label>Status<select value={examStatus} onChange={(event) => setExamStatus(event.target.value)}><option value="all">All statuses</option><option value="draft">Draft</option><option value="published">Published</option></select></label></div>{filteredExams.length ? <div className="assessments-list">{filteredExams.map((item) => <button type="button" key={item.id} className={`assessments-item${selected === item.id ? ' selected' : ''}`} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}><span><strong>{item.title}</strong><small>{item.subject} · {item.term} · {item.className}-{item.section}</small></span><span className="assessments-item-meta"><time dateTime={item.date}>{item.date}</time><span className={item.publishedAt ? 'assessments-status published' : 'assessments-status'}>{item.publishedAt ? 'Published' : 'Draft'}</span></span></button>)}</div> : <p className="student-muted">{exams.length ? 'No assessments match these filters.' : 'No assessments yet.'}</p>}</section>
      {exam && <section className="panel-card"><div className="assessments-heading"><h2>{exam.title} · {exam.subject}</h2>{canWrite && (user?.role === 'admin' || exam.authorId === user?.authUserId) && <div className="assessments-actions">{canEditExam && <button type="button" className="secondary-button" onClick={() => setForm({ id: exam.id, sectionKey: JSON.stringify(availableSections.find((item) => item.campusId === exam.campusId && item.className === exam.className && item.section === exam.section)), subject: exam.subject, title: exam.title, term: exam.term, date: exam.date, maximum: String(exam.maximumScore) })}>Edit</button>}{canEditExam && migrationReady && <button type="button" className="secondary-button" disabled={busy} onClick={() => void removeDraft()}>Remove draft</button>}<button type="button" className="primary-button" disabled={busy} onClick={() => void publish()}>{exam.publishedAt ? 'Unpublish' : 'Publish results'}</button></div>}</div>
        <p>Maximum: {exam.maximumScore} · {exam.publishedAt ? 'Published' : 'Draft'} · {roster.filter((item) => item.score !== null || item.absent).length}/{roster.length} marked</p>
        <button type="button" className="secondary-button" disabled={!roster.length} onClick={() => exportToCsv({ title: exam.title, filename: `marks-${exam.date}`, columns: ['Student ID', 'Student', 'Score', 'Maximum', 'Absent', 'Feedback'], rows: roster.map((row) => [row.studentCode, row.name, row.score ?? '', exam.maximumScore, row.absent ? 'Yes' : 'No', row.feedback ?? '']) })}>Download marks CSV</button>
        {canEditExam && migrationReady && <div className="assessments-bulk"><button type="button" className="secondary-button" disabled={busy || !roster.some((row) => drafts[row.studentId]?.absent || drafts[row.studentId]?.score !== '')} onClick={() => void saveBulk(roster.filter((row) => drafts[row.studentId]?.absent || drafts[row.studentId]?.score !== '').map((row) => ({ studentId: row.studentId, score: drafts[row.studentId].absent ? null : Number(drafts[row.studentId].score), absent: drafts[row.studentId].absent, feedback: drafts[row.studentId].feedback })))}>Save all entered marks</button><label>Import marks CSV<input type="file" accept=".csv,text/csv" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void importMarks(file); event.target.value = '' }} /></label><small>CSV columns: Student ID, Score, Absent, Feedback. Use Yes for absent and leave its score empty.</small></div>}
        <div className="assessments-roster">{roster.map((row) => <div key={row.studentId} className="assessments-student"><strong>{row.name} <small>{row.studentCode}</small></strong>{canEditExam ? <><label>Score<input type="number" min="0" max={exam.maximumScore} step="0.01" disabled={drafts[row.studentId]?.absent} value={drafts[row.studentId]?.score ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [row.studentId]: { ...current[row.studentId], score: event.target.value } }))} /></label><label>Absent<input type="checkbox" checked={drafts[row.studentId]?.absent ?? false} onChange={(event) => setDrafts((current) => ({ ...current, [row.studentId]: { ...current[row.studentId], absent: event.target.checked, score: event.target.checked ? '' : current[row.studentId]?.score ?? '' } }))} /></label><label>Feedback<input maxLength={1000} value={drafts[row.studentId]?.feedback ?? ''} onChange={(event) => setDrafts((current) => ({ ...current, [row.studentId]: { ...current[row.studentId], feedback: event.target.value } }))} /></label><button type="button" className="secondary-button" disabled={busy || (!drafts[row.studentId]?.absent && drafts[row.studentId]?.score === '')} onClick={() => void saveMark(row.studentId)}>Save</button></> : <span>{row.absent ? 'Absent' : row.score === null ? 'Not marked' : `${row.score} / ${exam.maximumScore}`}</span>}</div>)}</div>
      </section>}{user?.role === 'admin' && migrationReady && <><section className="panel-card assessments-grades"><h2>School grading scale</h2><p>Enter the minimum percentage and grade for each band. Include 0. This scale appears on student and parent report cards.</p><textarea aria-label="Grade bands" rows={6} value={gradeEditor} onChange={(event) => setGradeEditor(event.target.value)} /><button type="button" className="secondary-button" disabled={busy} onClick={() => void saveGrades()}>Save grading scale</button></section><section className="panel-card"><h2>Recent assessment audit</h2>{audit.length ? <div className="assessments-list">{audit.map((item) => <p key={item.id}>{new Date(item.createdAt).toLocaleString()} · {item.actorName} removed draft {item.details.title} ({item.details.subject}, {item.details.class}-{item.details.section}); {item.details.marksRemoved} marks removed.</p>)}</div> : <p>No draft removals recorded.</p>}</section></>}</> : <section className="panel-card"><div className="assessments-heading"><h2>Published results</h2><div className="assessments-actions"><button type="button" className="secondary-button" onClick={() => window.print()}>Print</button><button type="button" className="primary-button" disabled={!report.length || !identity} onClick={() => { if (identity) void downloadReportCardPdf(identity, report, reportGroups, gradeBands) }}>Download report-card PDF</button></div></div>{report.length ? <><div className="assessments-summary"><h3>Subject and term totals</h3>{reportGroups.map((group) => <p key={`${group.yearId}|${group.term}|${group.subject}`}><strong>{group.yearLabel ?? ''} · {group.term} · {group.subject}</strong><span>{group.earned} / {group.maximum} · {group.percentage}% · Grade {group.grade}</span></p>)}<h3>Term totals</h3>{termTotals.map((item) => <p key={`${item.yearId}|${item.term}`}><strong>{item.yearLabel ?? ''} · {item.term}</strong><span>{item.earned} / {item.maximum} · {item.percentage}% · Grade {item.grade}</span></p>)}</div><div className="assessments-list">{report.map((item) => <article key={item.id} className="assessments-result"><strong>{item.yearLabel ?? ''} · {item.term} · {item.subject} · {item.title}</strong><span>{item.date} · {item.studentAbsent ? 'Absent' : item.studentScore === null ? 'Pending mark' : `${item.studentScore} / ${item.maximumScore} (${item.percent}%) · Grade ${gradeFor(item.percent ?? 0, gradeBands)}`}</span>{item.studentFeedback && <p>{item.studentFeedback}</p>}</article>)}</div></> : <p>No published results yet.</p>}</section>}
    {!staff && history && <section className="panel-card"><div className="assessments-heading"><h2>Academic history</h2><button type="button" className="secondary-button" onClick={() => void downloadTranscriptPdf(history, gradeBands)}>Download transcript PDF</button></div><h3>Yearly placement</h3><div className="assessments-summary">{history.placements.map((item) => <p key={item.yearId}><strong>{item.year}</strong><span>{item.className}-{item.section} · {item.campus}</span></p>)}</div><h3>Subject totals across years</h3><div className="assessments-summary">{academicSubjectTotals(history, gradeBands).map((item) => <p key={`${item.year}|${item.term}|${item.subject}`}><strong>{item.year} · {item.term} · {item.subject}</strong><span>{item.earned} / {item.maximum} · {item.percentage}% · Grade {item.grade}</span></p>)}</div><h3>Term totals</h3><div className="assessments-summary">{[...new Set(history.results.map((item) => `${item.yearId}|${item.term}`))].map((key) => { const items = academicSubjectTotals(history, gradeBands).filter((item) => `${history.placements.find((placement) => placement.year === item.year)?.yearId}|${item.term}` === key); const earned = items.reduce((sum, item) => sum + item.earned, 0); const maximum = items.reduce((sum, item) => sum + item.maximum, 0); const percentage = maximum ? Math.round(1000 * earned / maximum) / 10 : 0; return <p key={key}><strong>{items[0]?.year} · {items[0]?.term}</strong><span>{earned} / {maximum} · {percentage}% · Grade {gradeFor(percentage, gradeBands)}</span></p> })}</div></section>}
  </section>
}
