import { useEffect, useState, type FormEvent } from 'react'
import { supabase } from './lib/supabase'
import './SchoolCalendarPage.css'

type Event = { id: string; campusId: string | null; kind: string; title: string; startsOn: string; endsOn: string }
type Snapshot = { years: Array<{ id: string; label: string; current: boolean }>; yearId: string; teachingDays: number[]; events: Event[] }
const empty = { id: '', campusId: '', kind: 'TERM', title: '', startsOn: '', endsOn: '' }
export default function SchoolCalendarPage() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [year, setYear] = useState('')
  const [form, setForm] = useState(empty)
  const [campuses, setCampuses] = useState<Array<{ id: string; name: string }>>([])
  const [refresh, setRefresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    if (!supabase) return
    let active = true
    void Promise.all([(supabase as any).rpc('school_calendar_snapshot', { target_year: year || null }), (supabase as any).rpc('school_setup_snapshot')]).then(([calendar, setup]) => {
      if (!active) return
      if (calendar.error) setError(calendar.error.message)
      else { setSnapshot(calendar.data); setError('') }
      if (!setup.error) setCampuses(setup.data?.campuses ?? [])
    })
    return () => { active = false }
  }, [year, refresh])
  async function save(event: FormEvent) {
    event.preventDefault()
    if (!supabase || !snapshot?.yearId) return
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc('save_school_calendar_event', { target_id: form.id || null, target_year: snapshot.yearId, target_campus: form.campusId || null, target_kind: form.kind, target_title: form.title, target_start: form.startsOn, target_end: form.endsOn })
    if (failure) setError(failure.message)
    else { setForm(empty); setNotice('Calendar event saved.'); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  async function remove(id: string) {
    if (!supabase || !window.confirm('Remove this calendar event?')) return
    setBusy(true); setError(''); setNotice('')
    const { error: failure } = await (supabase as any).rpc('remove_school_calendar_event', { target_id: id })
    if (failure) setError(failure.message)
    else { setForm(empty); setNotice('Calendar event removed.'); setRefresh((n) => n + 1) }
    setBusy(false)
  }
  return <section className="dashboard-page school-calendar-page">
    <header className="panel-header"><h1>School Calendar</h1><p className="student-muted">Set terms, holidays, closures and exam days for each academic year.</p></header>
    {error && <p className="communication-feedback error" role="alert">{error}</p>}
    {notice && <p className="communication-feedback success" role="status">{notice}</p>}
    <div className="panel-card"><label>Academic year<select value={year || snapshot?.yearId || ''} onChange={(event) => { setYear(event.target.value); setForm(empty) }}>{snapshot?.years.map((item) => <option value={item.id} key={item.id}>{item.label}{item.current ? ' · Current' : ''}</option>)}</select></label><p>Attendance is available on teaching days unless a holiday or closure applies. Exam days are shown as calendar markers.</p></div>
    <div className="school-calendar-grid"><section className="panel-card"><h2>Dates</h2>{snapshot?.events.length ? <div className="school-calendar-list">{snapshot.events.map((item) => <div key={item.id}><span><strong>{item.title}</strong><small>{item.kind.replace('_', ' ')} · {item.startsOn}{item.endsOn !== item.startsOn ? ` – ${item.endsOn}` : ''} · {campuses.find((campus) => campus.id === item.campusId)?.name ?? 'All campuses'}</small></span><span><button type="button" className="secondary-button compact-button" onClick={() => setForm({ ...item, campusId: item.campusId ?? '' })}>Edit</button> <button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void remove(item.id)}>Remove</button></span></div>)}</div> : <p>No dates recorded for this year.</p>}</section>
      <section className="panel-card"><h2>{form.id ? 'Edit date' : 'Add date'}</h2><form className="school-calendar-form" onSubmit={(event) => void save(event)}><label>Type<select value={form.kind} onChange={(event) => setForm({ ...form, kind: event.target.value })}><option value="TERM">Term</option><option value="HOLIDAY">Holiday</option><option value="CLOSURE">Closure</option><option value="EXAM_DAY">Exam day</option></select></label><label>Title<input required maxLength={120} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label><label>Campus<select value={form.campusId} onChange={(event) => setForm({ ...form, campusId: event.target.value })}><option value="">All campuses</option>{campuses.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label><div className="school-calendar-dates"><label>Start<input required type="date" value={form.startsOn} onChange={(event) => setForm({ ...form, startsOn: event.target.value, endsOn: form.endsOn || event.target.value })} /></label><label>End<input required type="date" min={form.startsOn} value={form.endsOn} onChange={(event) => setForm({ ...form, endsOn: event.target.value })} /></label></div><div className="school-calendar-actions"><button className="primary-button" disabled={busy || !snapshot}>Save date</button>{form.id && <button type="button" className="secondary-button" onClick={() => setForm(empty)}>Cancel edit</button>}</div></form></section></div>
  </section>
}
