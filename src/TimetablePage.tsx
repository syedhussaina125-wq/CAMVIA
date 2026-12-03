import { useEffect, useState, type FormEvent } from 'react'
import type { SessionUser } from './mockData'
import { supabase } from './lib/supabase'
import './TimetablePage.css'

type Year = { id: string; label: string; isCurrent: boolean }
type Slot = { id: string; yearId: string; campusId: string; className: string; section: string; subject: string; teacherId: string; teacherName: string; weekday: number; startsAt: string; endsAt: string; room: string; publishedAt: string | null }
type Section = { campusId: string; className: string; section: string; active: boolean }
type Period = { id: string; label: string; kind: 'LESSON' | 'BREAK'; startsAt: string; endsAt: string }
type Row = { campusId: string; className: string; section: string; count: number; toClass: string; toSection: string; action: 'PROMOTE' | 'GRADUATE' }
type Preview = { blockers: string[]; warnings: string[]; students: number; graduates: number; mappingRows: number; openHomework: number; publishedLessons: number; draftAssessments: number }
type TeachingAssignment = { user_id: string; campus_id: string; class_name: string; section: string; subject_name?: string }
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const blank = { id: '', sectionKey: '', subject: '', teacherId: '', weekday: 1, startsAt: '08:00', endsAt: '08:45', room: '' }

export default function TimetablePage({ mode = 'staff', user }: Readonly<{ mode?: 'staff' | 'student' | 'parent'; user?: SessionUser }>) {
  const admin = mode === 'staff' && user?.role === 'admin'
  const [years, setYears] = useState<Year[]>([])
  const [yearId, setYearId] = useState('')
  const [slots, setSlots] = useState<Slot[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [subjects, setSubjects] = useState<string[]>([])
  const [teachers, setTeachers] = useState<Array<{ id: string; full_name: string }>>([])
  const [classTeachers, setClassTeachers] = useState<TeachingAssignment[]>([])
  const [subjectTeachers, setSubjectTeachers] = useState<TeachingAssignment[]>([])
  const [periods, setPeriods] = useState<Period[]>([])
  const [teachingDays, setTeachingDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [campusNames, setCampusNames] = useState<Record<string, string>>({})
  const [form, setForm] = useState(blank)
  const [viewSection, setViewSection] = useState('')
  const [viewDay, setViewDay] = useState(0)
  const [viewQuery, setViewQuery] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [nextLabel, setNextLabel] = useState('')
  const [copyLessons, setCopyLessons] = useState(false)
  const [yearEndCopyReady, setYearEndCopyReady] = useState<boolean | null>(null)
  const [confirmation, setConfirmation] = useState('')
  const [preview, setPreview] = useState<{ key: string; data: Preview } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [refresh, setRefresh] = useState(0)
  const selectedYear = years.find((item) => item.id === yearId)
  const sectionOptions = [...new Map(slots.map((item) => [`${item.campusId}|${item.className}|${item.section}`, item])).values()]
    .sort((a, b) => `${campusNames[a.campusId] ?? ''} ${a.className}-${a.section}`.localeCompare(`${campusNames[b.campusId] ?? ''} ${b.className}-${b.section}`, undefined, { numeric: true }))
  const activeViewSection = viewSection === '*' || sectionOptions.some((item) => `${item.campusId}|${item.className}|${item.section}` === viewSection)
    ? viewSection : (sectionOptions[0] ? `${sectionOptions[0].campusId}|${sectionOptions[0].className}|${sectionOptions[0].section}` : '')
  const visibleSlots = slots.filter((item) => (activeViewSection === '*' || !activeViewSection || `${item.campusId}|${item.className}|${item.section}` === activeViewSection)
    && (!viewDay || item.weekday === viewDay)
    && (!viewQuery || `${item.subject} ${item.teacherName} ${item.room} ${item.className}-${item.section}`.toLowerCase().includes(viewQuery.trim().toLowerCase())))
  const section = sections.find((item) => JSON.stringify(item) === form.sectionKey)
  const availableTeachers = teachers.filter((teacher) => section && (
    classTeachers.some((assignment) => assignment.user_id === teacher.id && assignment.campus_id === section.campusId && assignment.class_name === section.className && assignment.section === section.section)
    || subjectTeachers.some((assignment) => assignment.user_id === teacher.id && assignment.campus_id === section.campusId && assignment.class_name === section.className && assignment.section === section.section && assignment.subject_name?.toLowerCase() === form.subject.toLowerCase())
  ))
  const mapping = rows.map((row) => ({ campusId: row.campusId, fromClass: row.className, fromSection: row.section, action: row.action, toClass: row.toClass.trim(), toSection: row.toSection.trim() }))
  const previewKey = JSON.stringify({ label: nextLabel.trim(), mapping, copyLessons })
  const currentPreview = preview?.key === previewKey ? preview.data : null
  const destinationReadiness = rows.filter((row) => row.action !== 'GRADUATE' && row.toClass && row.toSection).map((row) => ({
    label: `${campusNames[row.campusId] ?? row.campusId.slice(0, 8)} · ${row.toClass}-${row.toSection}`,
    classTeacher: classTeachers.some((item) => item.campus_id === row.campusId && item.class_name.toLowerCase() === row.toClass.toLowerCase() && item.section.toLowerCase() === row.toSection.toLowerCase()),
    subjectTeachers: subjectTeachers.filter((item) => item.campus_id === row.campusId && item.class_name.toLowerCase() === row.toClass.toLowerCase() && item.section.toLowerCase() === row.toSection.toLowerCase()).length,
    candidateLessons: slots.filter((item) => item.publishedAt && item.campusId === row.campusId && item.className.toLowerCase() === row.className.toLowerCase() && item.section.toLowerCase() === row.section.toLowerCase()).length,
  }))

  useEffect(() => {
    if (!supabase) return
    let active = true
    void Promise.all([(supabase as any).rpc('school_year_summary'), (supabase as any).rpc('my_timetable', { target_year: yearId || null })]).then(([a, b]) => {
      if (!active) return
      if (a.error || b.error) throw a.error ?? b.error
      const loaded = (a.data ?? []) as Year[]
      setYears(loaded); setSlots(b.data ?? [])
      if (!yearId) setYearId(loaded.find((item) => item.isCurrent)?.id ?? '')
    }).catch((e) => { if (active) setError(e.message ?? 'Could not load timetable.') })
    return () => { active = false }
  }, [yearId, refresh])

  useEffect(() => {
    if (!admin || !user?.schoolId || !supabase) return
    let active = true
    void Promise.all([(supabase as any).rpc('school_setup_snapshot'), (supabase as any).from('profiles').select('id,full_name').eq('school_id', user.schoolId).eq('role', 'TEACHER').eq('status', 'ACTIVE').order('full_name'), (supabase as any).rpc('school_progression_preview'), (supabase as any).from('teacher_class_assignments').select('user_id,campus_id,class_name,section').eq('school_id', user.schoolId).eq('active', true), (supabase as any).from('teacher_subject_assignments').select('user_id,campus_id,class_name,section,subject_name').eq('school_id', user.schoolId).eq('active', true)]).then(([a, b, c, d, e]) => {
      if (!active) return
      if (a.error || b.error || c.error || d.error || e.error) throw a.error ?? b.error ?? c.error ?? d.error ?? e.error
      const setup = a.data as { sections: Section[]; subjects: Array<{ name: string; active: boolean }>; periods: Period[]; teachingDays: number[]; campuses: Array<{ id: string; name: string }> }
      setSections(setup.sections.filter((item) => item.active)); setSubjects(setup.subjects.filter((item) => item.active).map((item) => item.name)); setTeachers(b.data ?? [])
      setClassTeachers(d.data ?? []); setSubjectTeachers(e.data ?? [])
      setPeriods(setup.periods.filter((item) => item.kind === 'LESSON')); setTeachingDays(setup.teachingDays)
      setForm((current) => {
        const first = setup.periods.find((item) => item.kind === 'LESSON')
        const validPeriod = setup.periods.some((item) => item.kind === 'LESSON' && item.startsAt.slice(0, 5) === current.startsAt && item.endsAt.slice(0, 5) === current.endsAt)
        return { ...current, weekday: setup.teachingDays.includes(current.weekday) ? current.weekday : setup.teachingDays[0] ?? 1,
          startsAt: validPeriod || !first ? current.startsAt : first.startsAt.slice(0, 5), endsAt: validPeriod || !first ? current.endsAt : first.endsAt.slice(0, 5) }
      })
      setCampusNames(Object.fromEntries(setup.campuses.map((item) => [item.id, item.name])))
      setRows((c.data ?? []).map((row: Omit<Row, 'toClass' | 'toSection' | 'action'>) => {
        const nextClass = /^\d+$/.test(row.className) ? String(Number(row.className) + 1) : row.className
        const exists = setup.sections.some((item) => item.active && item.campusId === row.campusId && item.className === nextClass && item.section === row.section)
        return { ...row, action: 'PROMOTE' as const, toClass: exists ? nextClass : '', toSection: exists ? row.section : '' }
      }))
    }).catch((e) => { if (active) setError(e.message ?? 'Could not load setup options.') })
    return () => { active = false }
  }, [admin, user?.schoolId, refresh])

  useEffect(() => {
    if (!admin || !supabase) return
    let active = true
    void (supabase as any).rpc('school_grade_scale').then(({ error: failure }: { error: { code?: string; message: string } | null }) => {
      if (active) setYearEndCopyReady(!failure)
    })
    return () => { active = false }
  }, [admin])

  async function call(name: string, args: Record<string, unknown>, success: string) {
    if (!supabase) return
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc(name, args)
    if (failure) setError(failure.message)
    else { setNotice(success); setRefresh((n) => n + 1) }
    setBusy(false)
    return !failure
  }
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!section) return
    const okay = await call('save_timetable_slot', { target_id: form.id || null, target_campus: section.campusId, target_class: section.className, target_section: section.section, target_subject: form.subject, target_teacher: form.teacherId, target_weekday: form.weekday, target_start: form.startsAt, target_end: form.endsAt, target_room: form.room }, 'Lesson saved as draft.')
    if (okay) setForm(blank)
  }
  async function previewAdvance() {
    if (!supabase) return
    setBusy(true); setError(''); setConfirmation('')
    const { data, error: failure } = await (supabase as any).rpc('preview_school_year_advance', { target_label: nextLabel.trim(), target_mapping: mapping })
    if (failure) setError(failure.message)
    else setPreview({ key: previewKey, data })
    setBusy(false)
  }
  async function advance() {
    if (!supabase || !currentPreview || currentPreview.blockers.length || confirmation !== nextLabel.trim()) return
    setBusy(true); setError('')
    const { data, error: failure } = yearEndCopyReady
      ? await (supabase as any).rpc('advance_school_year_with_timetable', { target_label: nextLabel.trim(), target_mapping: mapping, target_copy_lessons: copyLessons })
      : await (supabase as any).rpc('advance_school_year_checked', { target_label: nextLabel.trim(), target_mapping: mapping })
    if (failure) setError(failure.message)
    else { setNotice(`${data.studentsAdvanced} students advanced; ${data.studentsGraduated ?? 0} graduated. ${data.lessonsCopied ?? 0} timetable lessons copied as drafts; ${data.lessonsSkipped ?? 0} skipped.`); setNextLabel(''); setCopyLessons(false); setConfirmation(''); setPreview(null); setYearId(''); setRefresh((n) => n + 1) }
    setBusy(false)
  }

  return <section className="dashboard-page timetable-page">
    <header className="panel-header"><h1>Custom Timetable Maker & Academic Years</h1><p className="student-muted">Create lessons with your chosen class, subject, assigned teacher, teaching day, and editable school period. Publish when ready.</p></header>
    {error && <p className="communication-feedback error" role="alert">{error}</p>}{notice && <p className="communication-feedback success" role="status">{notice}</p>}
    <div className="panel-card timetable-controls"><label>Academic year <select value={yearId} onChange={(e) => setYearId(e.target.value)}>{years.map((item) => <option key={item.id} value={item.id}>{item.label}{item.isCurrent ? ' · Current' : ''}</option>)}</select></label><span>{slots.length} lessons</span></div>
    {admin && selectedYear?.isCurrent && <form className="panel-card timetable-form" onSubmit={(e) => void save(e)}><h2>{form.id ? 'Edit lesson' : 'Add lesson'}</h2>
      <label>Class / section<select required value={form.sectionKey} onChange={(e) => setForm({ ...form, sectionKey: e.target.value, teacherId: '' })}><option value="">Select class</option>{sections.map((item) => <option key={JSON.stringify(item)} value={JSON.stringify(item)}>{campusNames[item.campusId] ?? item.campusId.slice(0, 8)} · {item.className}-{item.section}</option>)}</select></label>
      <label>Subject<select required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value, teacherId: '' })}><option value="">Select subject</option>{subjects.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Teacher<select required value={form.teacherId} onChange={(e) => setForm({ ...form, teacherId: e.target.value })}><option value="">Select assigned teacher</option>{availableTeachers.map((item) => <option key={item.id} value={item.id}>{item.full_name}</option>)}</select></label>
      {section && form.subject && !availableTeachers.length && <p className="student-muted">Assign a class or subject teacher on the Teachers page before scheduling this lesson.</p>}
      <label>Day<select value={form.weekday} onChange={(e) => setForm({ ...form, weekday: Number(e.target.value) })}>{teachingDays.map((item) => <option key={item} value={item}>{days[item - 1]}</option>)}</select></label>
      <label>Period<select required value={`${form.startsAt}|${form.endsAt}`} onChange={(e) => { const [startsAt, endsAt] = e.target.value.split('|'); setForm({ ...form, startsAt, endsAt }) }}><option value="">Select period</option>{periods.map((item) => <option key={item.id} value={`${item.startsAt.slice(0, 5)}|${item.endsAt.slice(0, 5)}`}>{item.label} · {item.startsAt.slice(0, 5)}–{item.endsAt.slice(0, 5)}</option>)}</select></label>
      <label>Room<input maxLength={80} value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} /></label>
      <div className="timetable-actions"><button className="primary-button" disabled={busy}>Save lesson</button>{form.id && <button type="button" className="secondary-button" onClick={() => setForm(blank)}>Cancel edit</button>}</div>
    </form>}
    <section className="panel-card timetable-view-controls" aria-label="Timetable filters"><div><h2>Weekly timetable</h2><p className="student-muted">Showing {visibleSlots.length} of {slots.length} lessons</p></div><label>Class / section<select value={activeViewSection} onChange={(e) => setViewSection(e.target.value)}><option value="*">All classes</option>{sectionOptions.map((item) => <option key={`${item.campusId}|${item.className}|${item.section}`} value={`${item.campusId}|${item.className}|${item.section}`}>{campusNames[item.campusId] ?? 'Campus'} · {item.className}-{item.section}</option>)}</select></label><label>Day<select value={viewDay} onChange={(e) => setViewDay(Number(e.target.value))}><option value={0}>All days</option>{days.map((day, index) => <option key={day} value={index + 1}>{day}</option>)}</select></label><label>Find lesson<input type="search" value={viewQuery} onChange={(e) => setViewQuery(e.target.value)} placeholder="Subject, teacher, room…" /></label></section>
    {visibleSlots.length ? <div className="timetable-week">{days.map((day, index) => { const daySlots = visibleSlots.filter((item) => item.weekday === index + 1).sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.className.localeCompare(b.className, undefined, { numeric: true })); return daySlots.length ? <section className="panel-card timetable-day" key={day}><header className="timetable-day-header"><h2>{day}</h2><span className="timetable-day-count">{daySlots.length} {daySlots.length === 1 ? 'lesson' : 'lessons'}</span></header><div className="timetable-day-list">{daySlots.map((item) => <article className="timetable-slot" key={item.id}><div className="timetable-slot-top"><span className="timetable-slot-time">{item.startsAt.slice(0, 5)}–{item.endsAt.slice(0, 5)}</span><span className={`timetable-status ${item.publishedAt ? 'is-published' : 'is-draft'}`}>{item.publishedAt ? 'Published' : 'Draft'}</span></div><h3 className="timetable-slot-subject">{item.subject}</h3><div className="timetable-slot-meta">{campusNames[item.campusId] && <span>{campusNames[item.campusId]}</span>}<span>{item.className}-{item.section}</span><span>{item.teacherName}</span>{item.room && <span>Room {item.room}</span>}</div>{admin && selectedYear?.isCurrent && <div className="timetable-actions"><button type="button" className="secondary-button compact-button" onClick={() => setForm({ id: item.id, sectionKey: JSON.stringify({ campusId: item.campusId, className: item.className, section: item.section, active: true }), subject: item.subject, teacherId: item.teacherId, weekday: item.weekday, startsAt: item.startsAt.slice(0, 5), endsAt: item.endsAt.slice(0, 5), room: item.room })}>Edit</button><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void call('set_timetable_published', { target_id: item.id, target_published: !item.publishedAt }, item.publishedAt ? 'Lesson returned to draft.' : 'Lesson published.')}>{item.publishedAt ? 'Unpublish' : 'Publish'}</button><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => { if (window.confirm('Remove this lesson?')) void call('delete_timetable_slot', { target_id: item.id }, 'Lesson removed.') }}>Remove</button></div>}</article>)}</div></section> : null })}</div> : <p className="panel-card student-muted">No lessons match these filters.</p>}
    {admin && selectedYear?.isCurrent && <section className="panel-card timetable-progression"><h2>Advance academic year</h2><p>Map every active class to its destination. Open homework is archived; old lessons remain in the previous year.</p><label>New academic year<input value={nextLabel} maxLength={40} placeholder="e.g. 2027–2028" onChange={(e) => setNextLabel(e.target.value)} /></label>
      <div className="timetable-mappings">{rows.map((row, index) => <div className="timetable-mapping" key={`${row.campusId}|${row.className}|${row.section}`}><strong>{campusNames[row.campusId] ?? row.campusId.slice(0, 8)} · {row.className}-{row.section} · {row.count} students</strong><span>→</span><select aria-label={`Destination for ${row.className}-${row.section}`} value={row.action === 'GRADUATE' ? 'GRADUATE' : row.toClass ? JSON.stringify({ className: row.toClass, section: row.toSection }) : ''} onChange={(event) => setRows((current) => current.map((item, i) => {
        if (i !== index) return item
        if (event.target.value === 'GRADUATE') return { ...item, action: 'GRADUATE', toClass: '', toSection: '' }
        const destination = event.target.value ? JSON.parse(event.target.value) as { className: string; section: string } : null
        return { ...item, action: 'PROMOTE', toClass: destination?.className ?? '', toSection: destination?.section ?? '' }
      }))}><option value="">Select destination</option>{sections.filter((item) => item.campusId === row.campusId).map((item) => <option key={`${item.className}|${item.section}`} value={JSON.stringify({ className: item.className, section: item.section })}>{item.className}-{item.section}</option>)}<option value="GRADUATE">Graduate this class (Alumni)</option></select></div>)}</div>
      {yearEndCopyReady ? <label className="timetable-copy-option"><input type="checkbox" checked={copyLessons} onChange={(e) => setCopyLessons(e.target.checked)} /> Copy published lessons into mapped classes as unpublished drafts. Conflicting lessons and graduating classes are skipped.</label> : <p className="student-muted">Timetable copy is available after database migration 085. Existing year progression remains available.</p>}
      <button type="button" className="secondary-button" disabled={busy || !nextLabel.trim() || !rows.length} onClick={() => void previewAdvance()}>Preview progression</button>
      {currentPreview && <div className="timetable-preview"><p><strong>{currentPreview.students} students</strong> · {currentPreview.graduates ?? 0} to graduate across {currentPreview.mappingRows} class mappings · {currentPreview.openHomework} open homework assignments to archive · {currentPreview.draftAssessments} draft assessments to finish · {currentPreview.publishedLessons} published lessons retained in the old year</p><p>{copyLessons ? `Up to ${currentPreview.publishedLessons} published lessons will be considered for draft copy. Review copied and skipped counts after advancing, then check teacher assignments and publish the new schedule.` : 'The new year will start with an empty timetable. Teacher assignments remain active and should be reviewed for the destination classes.'}</p>
        <h3>Destination readiness</h3><div className="timetable-readiness">{destinationReadiness.map((item, index) => <p key={`${item.label}|${index}`}><strong>{item.label}</strong><span>Class teacher: {item.classTeacher ? 'assigned' : 'missing'} · Subject assignments: {item.subjectTeachers} · Published source lessons: {item.candidateLessons}{copyLessons ? ' (draft copy candidates)' : ''}</span></p>)}</div>
        {!!currentPreview.blockers.length && <div role="alert"><strong>Resolve before advancing</strong><ul>{currentPreview.blockers.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
        {!!currentPreview.warnings.length && <div><strong>Review teacher assignments</strong><ul>{currentPreview.warnings.map((item, i) => <li key={i}>{item}</li>)}</ul></div>}
        {!currentPreview.blockers.length && <><label>Type the new academic-year label to confirm<input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></label><button type="button" className="primary-button" disabled={busy || confirmation !== nextLabel.trim()} onClick={() => void advance()}>Advance school year</button></>}
      </div>}
    </section>}
  </section>
}
