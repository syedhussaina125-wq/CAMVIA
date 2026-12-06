import { useCallback, useEffect, useRef, useState } from 'react'
import type { SessionUser } from './mockData'
import { schoolDateKey } from './utils/schoolTimezone'
import { getTeacherAttendanceRoster, recordTeacherAttendance, scanTeacherCard, type TeacherAttendanceRow, type TeacherScanResult } from './services/teacherCards'
import './TeacherAttendancePage.css'

const scanMessage: Record<TeacherScanResult['status'], string> = {
  recorded: 'Attendance recorded.',
  already_recorded: 'Attendance was already recorded today.',
  invalid: 'Card QR is invalid.',
  replaced: 'This card was replaced. Scan the current card.',
  inactive: 'This teacher account is inactive.',
  outside_school: 'This teacher belongs to another school.',
}

export default function TeacherAttendancePage({ user }: Readonly<{ user: SessionUser }>) {
  const today = schoolDateKey(user.schoolTimezone)
  const [date, setDate] = useState(today)
  const [rows, setRows] = useState<TeacherAttendanceRow[]>([])
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const [retry, setRetry] = useState(0)
  const [drafts, setDrafts] = useState<Record<string, { status: 'PRESENT' | 'ABSENT' | 'LEAVE'; notes: string }>>({})
  const video = useRef<HTMLVideoElement>(null)
  const pending = useRef(false)
  const lastScan = useRef('')

  useEffect(() => {
    setDrafts({})
  }, [date])

  useEffect(() => {
    let active = true
    void getTeacherAttendanceRoster(date).then((items) => {
      if (active) { setRows(items ?? []); setError(''); setLoading(false) }
    }).catch((failure: unknown) => {
      if (active) { setError(failure instanceof Error ? failure.message : 'Could not load staff attendance.'); setLoading(false) }
    })
    return () => { active = false }
  }, [date, retry])

  const scan = useCallback(async (value: string) => {
    if (!value.trim() || pending.current) return
    pending.current = true
    setBusy(true); setError('')
    try {
      const result = await scanTeacherCard(value.trim())
      setMessage(result.teacherName ? `${result.teacherName}: ${scanMessage[result.status]}` : scanMessage[result.status])
      if (result.status === 'recorded' || result.status === 'already_recorded') {
        setDate(today)
        setRetry((count) => count + 1)
      }
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Could not scan teacher card.') }
    finally { pending.current = false; setBusy(false); setCode('') }
  }, [today])

  useEffect(() => {
    const preview = video.current
    if (!camera || !preview) return
    let active = true
    let stream: MediaStream | null = null
    let timer: number | undefined
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const frame = async (decode: typeof import('jsqr').default) => {
      if (!active || !context) return
      if (!pending.current && preview.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const scale = Math.min(1, 960 / Math.max(preview.videoWidth, preview.videoHeight))
        const width = Math.round(preview.videoWidth * scale)
        const height = Math.round(preview.videoHeight * scale)
        if (width && height) {
          canvas.width = width; canvas.height = height
          context.drawImage(preview, 0, 0, width, height)
          const pixels = context.getImageData(0, 0, width, height)
          const token = decode(pixels.data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? ''
          if (token && token !== lastScan.current) { lastScan.current = token; await scan(token) }
          if (!token) lastScan.current = ''
        }
      }
      if (active) timer = window.setTimeout(() => void frame(decode), 300)
    }
    void (async () => {
      try {
        const { default: decode } = await import('jsqr')
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return }
        preview.srcObject = stream
        await preview.play()
        void frame(decode)
      } catch { if (active) { setCamera(false); setError('Camera unavailable. Use the QR code field or a keyboard scanner.') } }
    })()
    return () => { active = false; if (timer) window.clearTimeout(timer); stream?.getTracks().forEach((track) => track.stop()); preview.srcObject = null }
  }, [camera, scan])

  async function saveManual(row: TeacherAttendanceRow) {
    const draft = drafts[row.userId] ?? { status: row.status ?? 'PRESENT', notes: row.notes ?? '' }
    setBusy(true); setError(''); setMessage('')
    try {
      await recordTeacherAttendance(row.userId, date, draft.status, draft.notes)
      setMessage(`${row.name}: attendance saved.`)
      setRetry((count) => count + 1)
    } catch (failure) {
      const msg = failure instanceof Error
        ? failure.message
        : (typeof failure === 'object' && failure !== null && 'message' in failure && typeof failure.message === 'string')
          ? failure.message
          : 'Could not save attendance.'
      setError(msg)
    }
    finally { setBusy(false) }
  }

  const present = rows.filter((row) => row.status === 'PRESENT').length
  return <section className="dashboard-page teacher-attendance-page">
    <div className="panel-header flex-header"><div><h1>Teacher attendance</h1><p>Scan teacher ID cards for today, or record a manual status.</p></div><span className="badge-soft">{present} of {rows.length} present</span></div>
    <div className="panel-card teacher-attendance-scanner">
      <h2>Scan teacher ID card</h2><p>The QR records Present for today. Replaced and inactive cards are rejected.</p>
      <div className="teacher-attendance-controls"><input aria-label="Teacher card QR code" placeholder="Scan or paste QR code" value={code} onChange={(event) => setCode(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void scan(code) } }} /><button type="button" className="primary-button" disabled={busy || !code.trim()} onClick={() => void scan(code)}>Check QR</button>{typeof navigator.mediaDevices?.getUserMedia === 'function' ? <button type="button" className="secondary-button" onClick={() => setCamera(!camera)}>{camera ? 'Stop camera' : 'Start camera'}</button> : null}</div>
      {camera ? <video ref={video} muted playsInline aria-label="Teacher QR camera preview" width={340} /> : null}
      {message ? <p role="status">{message}</p> : null}{error ? <p role="alert">{error}</p> : null}
    </div>
    <div className="panel-card">
      <div className="panel-header flex-header"><h2>Daily roster</h2><label>Date <input type="date" value={date} max={today} onChange={(event) => { setLoading(true); setDate(event.target.value) }} /></label></div>
      {loading ? <p>Loading teachers…</p> : rows.length ? <div className="teacher-attendance-list">{rows.map((row) => {
        const draft = drafts[row.userId] ?? { status: row.status ?? 'PRESENT', notes: row.notes ?? '' }
        return <div className="teacher-attendance-row" key={row.userId}><div><strong>{row.name}</strong><small>{row.staffCode} · {row.campus || 'School'}</small></div><span>{row.status ? `${row.status.toLowerCase()} · ${row.source?.toLowerCase()}` : 'Not marked'}</span><select aria-label={`Status for ${row.name}`} value={draft.status} onChange={(event) => setDrafts((current) => ({ ...current, [row.userId]: { ...draft, status: event.target.value as typeof draft.status } }))}><option value="PRESENT">Present</option><option value="ABSENT">Absent</option><option value="LEAVE">Leave</option></select><input aria-label={`Note for ${row.name}`} placeholder="Optional note" maxLength={1000} value={draft.notes} onChange={(event) => setDrafts((current) => ({ ...current, [row.userId]: { ...draft, notes: event.target.value } }))} /><button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void saveManual(row)}>Save</button></div>
      })}</div> : <p>No active teachers are assigned to this school.</p>}
    </div>
  </section>
}
