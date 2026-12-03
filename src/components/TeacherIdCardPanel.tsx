import { useEffect, useState } from 'react'
import { prepareStudentIdPhoto } from '../services/studentIdCard'
import { downloadTeacherIdCard, renderTeacherIdCard } from '../services/teacherIdCard'
import { getMyTeacherAttendance, getTeacherCard, replaceTeacherCard, setTeacherCardPhoto, type MyTeacherAttendance, type TeacherCard } from '../services/teacherCards'
import './StudentIdCardPanel.css'

export function TeacherIdCardPanel({ userId, canReplace = false, showHistory = false }: Readonly<{ userId: string; canReplace?: boolean; showHistory?: boolean }>) {
  const [card, setCard] = useState<TeacherCard | null>(null)
  const [sides, setSides] = useState<Awaited<ReturnType<typeof renderTeacherIdCard>> | null>(null)
  const [history, setHistory] = useState<MyTeacherAttendance[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    void getTeacherCard(userId).then((value) => {
      if (active) { setCard(value); setError('') }
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not load teacher card.')
    })
    if (showHistory) void getMyTeacherAttendance().then((items) => { if (active) setHistory(items ?? []) }).catch(() => {})
    return () => { active = false }
  }, [userId, retry, showHistory])
  useEffect(() => {
    if (!card?.token) return
    let active = true
    void renderTeacherIdCard(card).then((value) => { if (active) setSides(value) }).catch(() => { if (active) setError('Could not render teacher card.') })
    return () => { active = false }
  }, [card])

  async function savePhoto(file: File | null) {
    if (busy) return
    setBusy(true); setError('')
    try {
      const photo = file ? await prepareStudentIdPhoto(file) : null
      await setTeacherCardPhoto(userId, photo)
      setSides(null)
      setCard((current) => current ? { ...current, photo } : current)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not save photo.') }
    finally { setBusy(false) }
  }
  async function replace() {
    if (!window.confirm('Replace this teacher card? Its previous QR will stop working.')) return
    setBusy(true); setError('')
    try {
      const token = await replaceTeacherCard(userId)
      setSides(null)
      setCard((current) => current ? { ...current, token } : current)
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not replace card.') }
    finally { setBusy(false) }
  }
  return <section className="panel-card student-id-panel">
    <h2>Teacher ID card</h2>
    {!card && !error ? <p>Loading card…</p> : null}
    {error ? <p role="alert">{error} <button type="button" className="secondary-button" onClick={() => setRetry((value) => value + 1)}>Retry</button></p> : null}
    {card && <>
      <p>{card.name} · {card.staffCode} · {card.campus || card.school}. Scan its QR for staff attendance.</p>
      {card.status !== 'ACTIVE' ? <p>Inactive teachers cannot use QR attendance.</p> : null}
      <div className="student-id-actions">
        <label>Card photo <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy}
          onChange={(event) => { const file = event.currentTarget.files?.[0]; if (file) void savePhoto(file); event.currentTarget.value = '' }} /></label>
        {card.photo ? <button type="button" className="secondary-button" disabled={busy} onClick={() => void savePhoto(null)}>Remove photo</button> : null}
      </div>
      {sides ? <div className="student-id-sides"><figure><img src={sides.front} alt="Teacher ID card front" /><figcaption>Front</figcaption></figure><figure><img src={sides.back} alt="Teacher ID card back with attendance QR" /><figcaption>Back</figcaption></figure></div> : null}
      <div className="student-id-actions">
        <button type="button" className="primary-button" disabled={busy || !sides} onClick={() => { if (sides) void downloadTeacherIdCard(sides, card.staffCode) }}>Download printable PDF</button>
        {canReplace ? <button type="button" className="secondary-button" disabled={busy || card.status !== 'ACTIVE'} onClick={() => void replace()}>Replace QR card</button> : null}
      </div>
      {showHistory ? <div><h3>My attendance, last 90 days</h3>{history.length ? <ul>{history.map((item) => <li key={item.date}>{item.date} · {item.status.toLowerCase()} ({item.source.toLowerCase()})</li>)}</ul> : <p>No attendance recorded yet.</p>}</div> : null}
    </>}
  </section>
}
