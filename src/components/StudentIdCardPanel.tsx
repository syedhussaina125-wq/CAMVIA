import { useEffect, useState } from 'react'
import type { Student } from '../studentData'
import { fetchCurrentStudentIdCard, issueAttendanceQr, saveStudentIdCardPhoto, type CurrentStudentIdCard } from '../services/attendance'
import { downloadStudentIdCard, prepareStudentIdPhoto, renderStudentIdCard } from '../services/studentIdCard'
import './StudentIdCardPanel.css'

type CardSides = Awaited<ReturnType<typeof renderStudentIdCard>>

export function StudentIdCardPanel({ student, school, canIssue = true }: Readonly<{ student: Pick<Student, 'id' | 'status' | 'firstName' | 'lastName' | 'className' | 'section' | 'studentId'>; school: string; canIssue?: boolean }>) {
  const [current, setCurrent] = useState<CurrentStudentIdCard | null>(null)
  const [sides, setSides] = useState<CardSides | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [renderError, setRenderError] = useState('')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    if (student.status !== 'Active') return
    const request = new AbortController()
    void fetchCurrentStudentIdCard(student.id, request.signal).then((payload) => {
      if (request.signal.aborted) return
      setCurrent(payload)
      setState('ready')
    }).catch((failure: unknown) => {
      if (request.signal.aborted) return
      setError(failure instanceof Error ? failure.message : 'Could not load the current student ID card.')
      setState('error')
    })
    return () => request.abort()
  }, [retry, student.id, student.status])

  useEffect(() => {
    if (!current || student.status !== 'Active') return
    let active = true
    void renderStudentIdCard(student, school, current.payload, current.photo).then((rendered) => {
      if (active) setSides(rendered)
    }).catch(() => {
      if (active) setRenderError('Could not render the student ID card. Try a different photo or remove it.')
    })
    return () => { active = false }
  }, [current, school, student])

  const reload = () => {
    setError('')
    setState('loading')
    setRetry((attempt) => attempt + 1)
  }

  async function issue() {
    if (busy) return
    if (current && !window.confirm('Replace this student ID card? The previous QR will stop working.')) return
    setBusy(true)
    setError('')
    try {
      const payload = await issueAttendanceQr(student.id)
      setSides(null)
      setRenderError('')
      setCurrent({ payload, photo: current?.photo ?? null })
    } catch (failure) {
      setSides(null)
      setCurrent(null)
      setError(failure instanceof Error ? failure.message : 'Could not issue the student ID card.')
      setState('error')
    } finally {
      setBusy(false)
    }
  }

  async function download() {
    if (!sides || busy) return
    setBusy(true)
    setError('')
    try {
      await downloadStudentIdCard(sides, student.studentId)
    } catch {
      setError('Could not download the student ID card. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function changePhoto(file: File | null) {
    if (!current || busy) return
    setBusy(true)
    setError('')
    try {
      const photo = file ? await prepareStudentIdPhoto(file) : null
      await saveStudentIdCardPhoto(student.id, photo)
      setSides(null)
      setRenderError('')
      setCurrent({ ...current, photo })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not save the card photo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel-card student-id-panel" aria-labelledby="student-id-title">
      <h2 id="student-id-title">Student ID card</h2>
      {student.status !== 'Active' ? <p>ID cards are available for active students.</p> : (
        <>
          {state === 'loading' && <p role="status">Loading current card…</p>}
          {state === 'ready' && <>
            <p className="student-id-intro">{current ? 'Current student identity card · Use its QR for attendance. Print both sides at actual size.' : 'No ID card has been issued for this student.'}</p>
            <div className={`student-id-workspace${sides ? ' has-preview' : ''}`}>
              {sides && <div className="student-id-sides">
                <figure><img src={sides.front} alt="Front of the current student ID card" /><figcaption>Front</figcaption></figure>
                <figure><img src={sides.back} alt="Back of the current student ID card with attendance QR" /><figcaption>Back</figcaption></figure>
              </div>}
              <div className="student-id-controls">
                {current && <div className="student-id-photo-controls">
                  <label className="student-id-photo-field">
                    <span>Student ID photo</span>
                    <input type="file" accept="image/jpeg,image/png,image/webp" aria-describedby="student-id-photo-help" disabled={busy}
                      onChange={(event) => {
                        const file = event.currentTarget.files?.[0]
                        if (file) void changePhoto(file)
                        event.currentTarget.value = ''
                      }} />
                  </label>
                  <p id="student-id-photo-help" className="student-id-photo-help">JPG, PNG, or WebP · Up to 10 MB · Cropped to fit the card</p>
                  {current.photo && <button type="button" className="secondary-button" disabled={busy} onClick={() => void changePhoto(null)}>Remove photo</button>}
                </div>}
                <div className="student-id-actions">
                  {canIssue && <button type="button" className={current ? 'secondary-button' : 'primary-button'} disabled={busy} onClick={() => void issue()}>
                    {current ? 'Replace card' : 'Create identity card'}
                  </button>}
                  {current && <button type="button" className="primary-button" disabled={!sides || busy} onClick={() => void download()}>Download printable PDF</button>}
                </div>
              </div>
            </div>
          </>}
          {error && <p role="alert">{error}</p>}
          {renderError && <p role="alert">{renderError}</p>}
          {state === 'error' && <button type="button" className="secondary-button" onClick={reload}>Reload current card</button>}
        </>
      )}
    </section>
  )
}
