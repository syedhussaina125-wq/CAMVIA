import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from './lib/supabase'
import './SchoolSetupPage.css'

type Campus = { id: string; name: string; code: string; status: string }
type Section = { id: string; campusId: string; className: string; section: string; active: boolean }
type Subject = { id: string; name: string; active: boolean }
type Period = { id: string; order: number; label: string; kind: 'LESSON' | 'BREAK'; startsAt: string; endsAt: string }
type Setup = {
  schoolName: string; academicYear: string | null; activeStudents: number; studentAccounts: number;
  activeTeachers: number; classTeacherAssignments: number; subjectTeacherAssignments: number; publishedLessons: number;
  teachingDays: number[]; campuses: Campus[]; sections: Section[]; subjects: Subject[]; periods: Period[]
}
const weekdays = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const emptyPeriod = { id: '', order: 9, label: '', kind: 'LESSON' as const, startsAt: '13:45', endsAt: '14:30' }

export default function SchoolSetupPage() {
  const [setup, setSetup] = useState<Setup | null>(null)
  const [campus, setCampus] = useState({ name: '', code: '', address: '' })
  const [section, setSection] = useState({ id: '', campusId: '', className: '', section: '' })
  const [subject, setSubject] = useState({ id: '', name: '' })
  const [period, setPeriod] = useState<Period | typeof emptyPeriod>(emptyPeriod)
  const [sectionCounts, setSectionCounts] = useState<Record<string, number>>({})
  const [assignedClasses, setAssignedClasses] = useState<string[]>([])
  const [move, setMove] = useState({ source: '', destination: '' })
  const [days, setDays] = useState<number[]>([1, 2, 3, 4, 5])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    if (!supabase) return
    let active = true
    void (supabase as any).rpc('school_setup_snapshot').then(({ data, error }: { data: Setup | null; error: Error | null }) => {
      if (!active) return
      if (error || !data) setError(error?.message ?? 'School setup is unavailable.')
      else { setSetup(data); setDays(data.teachingDays ?? [1, 2, 3, 4, 5]); setError('') }
    })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (!supabase) return
    void (supabase as any).from('teacher_class_assignments').select('campus_id,class_name,section').eq('active', true).then(({ data }: { data: Array<{ campus_id: string; class_name: string; section: string }> | null }) => {
      if (data) setAssignedClasses(data.map((row) => `${row.campus_id}|${row.class_name.toLowerCase()}|${row.section.toLowerCase()}`))
    })
  }, [refresh])

  useEffect(() => {
    if (!supabase) return
    void (supabase as any).rpc('school_section_roster_counts').then(({ data }: { data: Array<{ sectionId: string; students: number }> | null }) => {
      if (data) setSectionCounts(Object.fromEntries(data.map((row) => [row.sectionId, row.students])))
    })
  }, [refresh])

  async function mutate(name: string, args: Record<string, unknown>, message: string) {
    if (!supabase || busy) return false
    setBusy(true); setError(''); setNotice('')
    try {
      const { error } = await (supabase as any).rpc(name, args)
      if (error) throw error
      setNotice(message); setRefresh((value) => value + 1)
      return true
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'The setup change failed.')
      return false
    } finally { setBusy(false) }
  }

  async function addCampus(event: FormEvent) {
    event.preventDefault()
    if (await mutate('create_school_campus', { target_name: campus.name, target_code: campus.code, target_address: campus.address }, 'Campus added.')) setCampus({ name: '', code: '', address: '' })
  }
  async function saveSection(event: FormEvent) {
    event.preventDefault()
    if (await mutate('save_school_section', { target_id: section.id || null, target_campus: section.campusId, target_class: section.className, target_section: section.section, target_active: true }, section.id ? 'Class section updated.' : 'Class section added.')) setSection({ id: '', campusId: '', className: '', section: '' })
  }
  async function saveSubject(event: FormEvent) {
    event.preventDefault()
    if (await mutate('save_school_subject', { target_id: subject.id || null, target_name: subject.name, target_active: true }, subject.id ? 'Subject updated.' : 'Subject added.')) setSubject({ id: '', name: '' })
  }
  async function savePeriod(event: FormEvent) {
    event.preventDefault()
    if (await mutate('save_school_period', { target_id: period.id || null, target_order: Number(period.order), target_label: period.label, target_kind: period.kind, target_start: period.startsAt, target_end: period.endsAt }, 'Period saved.')) setPeriod(emptyPeriod)
  }
  async function moveStudents(event: FormEvent) {
    event.preventDefault()
    const source = setup?.sections.find((item) => item.id === move.source)
    const destination = setup?.sections.find((item) => item.id === move.destination)
    if (!source || !destination || source.id === destination.id) return
    if (!window.confirm(`Move ${sectionCounts[source.id] ?? 0} active students from ${source.className}-${source.section} to ${destination.className}-${destination.section}?`)) return
    if (await mutate('move_school_section_students', { source_section: source.id, destination_section: destination.id }, 'Students moved. Current-year placements were updated.')) setMove({ source: '', destination: '' })
  }

  if (!setup && !error) return <section className="dashboard-page"><h1>School Setup</h1><p>Loading school setup…</p></section>
  const missingClassTeachers = setup?.sections.filter((item) => item.active && (sectionCounts[item.id] ?? 0) > 0 && !assignedClasses.includes(`${item.campusId}|${item.className.toLowerCase()}|${item.section.toLowerCase()}`)) ?? []
  const missingNextSections = setup?.sections.filter((item) => item.active && (sectionCounts[item.id] ?? 0) > 0 && /^\d+$/.test(item.className) && !setup.sections.some((next) => next.active && next.campusId === item.campusId && next.section === item.section && next.className === String(Number(item.className) + 1))) ?? []
  return <section className="dashboard-page school-setup-page">
    <header className="panel-header"><h1>School Setup</h1><p className="student-muted">Configure the school from the owner account, then publish the real timetable.</p></header>
    {error && <p className="communication-feedback error" role="alert">{error}</p>}
    {notice && <p className="communication-feedback success" role="status">{notice}</p>}
    {setup && <>
      <div className="school-setup-summary">
        <div className="panel-card"><span>School</span><strong>{setup.schoolName}</strong><small>{setup.academicYear || 'Academic year not set'}</small></div>
        <div className="panel-card"><span>Students with access</span><strong>{setup.studentAccounts} / {setup.activeStudents}</strong></div>
        <div className="panel-card"><span>Class teachers</span><strong>{setup.classTeacherAssignments} / {setup.sections.filter((item) => item.active).length} sections</strong></div>
        <div className="panel-card"><span>Subject teachers</span><strong>{setup.subjectTeacherAssignments}</strong></div>
        <div className="panel-card"><span>Published lessons</span><strong>{setup.publishedLessons}</strong></div>
      </div>
      <div className="panel-card"><h2>Manage school</h2><div className="school-setup-links"><Link to="/administration">School profile & campus details</Link><Link to="/teachers">Teachers & their assignments</Link><Link to="/students">Students & class placement</Link><Link to="/student-accounts">Student portal accounts</Link><Link to="/timetable">Custom timetable maker</Link><Link to="/school-calendar">School calendar</Link><Link to="/assessments">Exams & gradebook</Link><Link to="/reports">Check reports</Link></div></div>
      <section className="panel-card"><h2>Operational readiness</h2><ul><li>{setup.studentAccounts}/{setup.activeStudents} active students have portal accounts.</li><li>{missingClassTeachers.length} populated sections need a class teacher.{missingClassTeachers.length > 0 && <span> {missingClassTeachers.map((item) => `${item.className}-${item.section}`).join(', ')}</span>}</li><li>{setup.subjectTeacherAssignments} subject-teacher assignments are active.</li><li>{setup.publishedLessons} timetable lessons are published.</li><li>{missingNextSections.length} populated sections need a next-class or graduation decision at year-end.{missingNextSections.length > 0 && <span> {missingNextSections.map((item) => `${item.className}-${item.section}`).join(', ')}</span>}</li></ul><p>Review the year-end preview before advancing; it checks the mappings and unfinished assessments again.</p></section>
      <div className="school-setup-grid">
        <section className="panel-card"><h2>Campuses</h2><ul>{setup.campuses.map((item) => <li key={item.id}>{item.name} · {item.code} · {item.status}</li>)}</ul><form className="school-setup-form" onSubmit={(event) => void addCampus(event)}><h3>Add campus</h3><label>Name<input required maxLength={160} value={campus.name} onChange={(event) => setCampus({ ...campus, name: event.target.value })} /></label><label>Code<input required maxLength={30} value={campus.code} onChange={(event) => setCampus({ ...campus, code: event.target.value })} /></label><label>Address<input value={campus.address} onChange={(event) => setCampus({ ...campus, address: event.target.value })} /></label><button className="primary-button" disabled={busy}>Add campus</button></form></section>
        <section className="panel-card"><h2>Classes & sections</h2><p>{setup.sections.filter((item) => item.active).length} active sections. Move active students before renaming or deactivating their section.</p>
          <div className="school-setup-list">{setup.sections.map((item) => <div key={item.id}><span>{setup.campuses.find((campus) => campus.id === item.campusId)?.name ?? 'Campus'} · {item.className}-{item.section}{!item.active ? ' · Inactive' : ''}</span><span className="school-setup-row-actions"><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => setSection({ id: item.id, campusId: item.campusId, className: item.className, section: item.section })}>Edit</button><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void mutate('save_school_section', { target_id: item.id, target_campus: item.campusId, target_class: item.className, target_section: item.section, target_active: !item.active }, item.active ? 'Section deactivated.' : 'Section activated.')}>{item.active ? 'Deactivate' : 'Activate'}</button></span></div>)}</div>
          <form className="school-setup-form" onSubmit={(event) => void saveSection(event)}><h3>{section.id ? 'Edit class section' : 'Add class section'}</h3><label>Campus<select required value={section.campusId} onChange={(event) => setSection({ ...section, campusId: event.target.value })}><option value="">Select campus</option>{setup.campuses.filter((item) => item.status === 'ACTIVE').map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Class<input required maxLength={60} value={section.className} onChange={(event) => setSection({ ...section, className: event.target.value })} /></label><label>Section<input required maxLength={60} value={section.section} onChange={(event) => setSection({ ...section, section: event.target.value })} /></label><div className="school-setup-row-actions"><button className="primary-button" disabled={busy}>{section.id ? 'Save section' : 'Add section'}</button>{section.id && <button type="button" className="secondary-button" onClick={() => setSection({ id: '', campusId: '', className: '', section: '' })}>Cancel</button>}</div></form></section>
        <section className="panel-card"><h2>Subjects</h2><div className="school-setup-list">{setup.subjects.map((item) => <div key={item.id}><span>{item.name}{!item.active ? ' · Inactive' : ''}</span><span className="school-setup-row-actions"><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => setSubject({ id: item.id, name: item.name })}>Edit</button><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void mutate('save_school_subject', { target_id: item.id, target_name: item.name, target_active: !item.active }, item.active ? 'Subject deactivated.' : 'Subject activated.')}>{item.active ? 'Deactivate' : 'Activate'}</button></span></div>)}</div><form className="school-setup-form" onSubmit={(event) => void saveSubject(event)}><h3>{subject.id ? 'Edit subject' : 'Add subject'}</h3><label>Subject name<input required maxLength={100} value={subject.name} onChange={(event) => setSubject({ ...subject, name: event.target.value })} /></label><div className="school-setup-row-actions"><button className="primary-button" disabled={busy}>{subject.id ? 'Save subject' : 'Add subject'}</button>{subject.id && <button type="button" className="secondary-button" onClick={() => setSubject({ id: '', name: '' })}>Cancel</button>}</div></form></section>
        <section className="panel-card"><h2>Teaching days</h2><div className="school-setup-days">{weekdays.map((day, index) => <label key={day}><input type="checkbox" checked={days.includes(index + 1)} onChange={() => setDays((current) => current.includes(index + 1) ? current.filter((value) => value !== index + 1) : [...current, index + 1].sort())} />{day}</label>)}</div><button type="button" className="primary-button" disabled={busy || !days.length} onClick={() => void mutate('save_school_setup_rule', { target_days: days }, 'Teaching days saved.')}>Save days</button></section>
      </div>
      <section className="panel-card"><h2>Bulk move students between sections</h2><p>Move all active students within the same campus. Historical attendance stays with the original class; current-year placements update with the student records.</p><form className="school-setup-form school-setup-period-form" onSubmit={(event) => void moveStudents(event)}><label>From section<select required value={move.source} onChange={(event) => setMove({ source: event.target.value, destination: '' })}><option value="">Select source</option>{setup.sections.filter((item) => item.active && (sectionCounts[item.id] ?? 0) > 0).map((item) => <option key={item.id} value={item.id}>{setup.campuses.find((campus) => campus.id === item.campusId)?.name} · {item.className}-{item.section} · {sectionCounts[item.id]} students</option>)}</select></label><label>To section<select required value={move.destination} onChange={(event) => setMove({ ...move, destination: event.target.value })}><option value="">Select destination</option>{setup.sections.filter((item) => item.active && item.id !== move.source && item.campusId === setup.sections.find((source) => source.id === move.source)?.campusId).map((item) => <option key={item.id} value={item.id}>{setup.campuses.find((campus) => campus.id === item.campusId)?.name} · {item.className}-{item.section}</option>)}</select></label><button className="primary-button" disabled={busy || !move.source || !move.destination}>Move students</button></form></section>
      <section className="panel-card"><h2>Daily periods</h2><p>Editable starting template. Choose these times when scheduling lessons.</p><div className="school-setup-periods">{setup.periods.map((item) => <button type="button" key={item.id} className="secondary-button" onClick={() => setPeriod(item)}>{item.order}. {item.label} · {item.startsAt.slice(0, 5)}–{item.endsAt.slice(0, 5)}{item.kind === 'BREAK' ? ' · Break' : ''}</button>)}</div><form className="school-setup-form school-setup-period-form" onSubmit={(event) => void savePeriod(event)}><h3>{period.id ? 'Edit period' : 'Add period'}</h3><label>Order<input required type="number" min={1} max={30} value={period.order} onChange={(event) => setPeriod({ ...period, order: Number(event.target.value) })} /></label><label>Label<input required maxLength={60} value={period.label} onChange={(event) => setPeriod({ ...period, label: event.target.value })} /></label><label>Type<select value={period.kind} onChange={(event) => setPeriod({ ...period, kind: event.target.value as Period['kind'] })}><option value="LESSON">Lesson</option><option value="BREAK">Break</option></select></label><label>Start<input required type="time" value={period.startsAt.slice(0, 5)} onChange={(event) => setPeriod({ ...period, startsAt: event.target.value })} /></label><label>End<input required type="time" value={period.endsAt.slice(0, 5)} onChange={(event) => setPeriod({ ...period, endsAt: event.target.value })} /></label><div className="school-setup-row-actions"><button className="primary-button" disabled={busy}>Save period</button>{period.id && <button type="button" className="secondary-button" onClick={() => setPeriod(emptyPeriod)}>Cancel edit</button>}</div></form></section>
    </>}
  </section>
}
