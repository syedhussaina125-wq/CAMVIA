import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import './AttendanceQrPanel.css'
import type { AttendanceClass } from '../attendanceData'
import { resolveAttendanceQr, type AttendanceQrResult } from '../services/attendance'

const scanMessages: Record<Exclude<AttendanceQrResult['status'], 'valid'>, string> = {
  invalid: 'This card is invalid or unavailable for this class.',
  replaced: 'This card was replaced. Scan the latest card.',
  inactive: 'This card belongs to an inactive student.',
  wrong_class: 'This card belongs to another class or section.',
  unavailable: 'You do not have permission to scan cards for this class.',
  finalized: 'Attendance is finalized. Use the existing correction controls.',
}

export function AttendanceQrPanel({ scope, organizationId, date, canIssue, canScan, onScan }: Readonly<{
  scope: AttendanceClass
  organizationId: string
  date: string
  canIssue: boolean
  canScan: boolean
  onScan: (studentId: string) => string
}>) {
  const [code, setCode] = useState('')


  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [camera, setCamera] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const pendingScan = useRef<AbortController | null>(null)

  const mounted = useRef(false)
  const stopCamera = useRef<(() => void) | null>(null)
  const applyScan = useRef(onScan)

  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      pendingScan.current?.abort()
      stopCamera.current?.()
    }
  }, [])

  useLayoutEffect(() => { applyScan.current = onScan }, [onScan])
  useEffect(() => { input.current?.focus() }, [])

  async function scan(value: string) {
    if (!canScan || pendingScan.current || !value.trim()) return
    const request = new AbortController()
    pendingScan.current = request
    setBusy(true)
    setMessage('Checking card…')
    try {
      const result = await resolveAttendanceQr(value, scope, organizationId, date, request.signal)
      if (request.signal.aborted) return
      setMessage(result.status === 'valid' ? applyScan.current(result.studentId) : scanMessages[result.status])
      if (result.status === 'finalized' || result.status === 'unavailable') {
        stopCamera.current?.()
        setCamera(false)
      }
    } catch {
      if (!request.signal.aborted) setMessage('Could not check this card. Try again or mark attendance manually.')
    } finally {
      pendingScan.current = null
      if (mounted.current) setBusy(false)
    }
  }
  const scanRef = useRef(scan)
  useLayoutEffect(() => { scanRef.current = scan })

  useEffect(() => {
    const preview = video.current
    if (!camera || !canScan || !preview) return
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    let active = true
    let stream: MediaStream | undefined
    let timer: number | undefined
    let last = ''
    const stop = () => {
      active = false
      if (timer !== undefined) window.clearTimeout(timer)
      stream?.getTracks().forEach((track) => track.stop())
      preview.srcObject = null
    }
    stopCamera.current = stop

    function cameraUnavailable() {
      if (!active) return
      stop()
      setCamera(false)
      setMessage('Camera unavailable. Use a keyboard scanner or mark attendance manually.')
    }

    const frame = async (decode: typeof import('jsqr').default) => {
      if (!active || !context) return
      try {
        if (!pendingScan.current && preview.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          const scale = Math.min(1, 960 / Math.max(preview.videoWidth, preview.videoHeight))
          const width = Math.round(preview.videoWidth * scale)
          const height = Math.round(preview.videoHeight * scale)
          if (width > 0 && height > 0) {
            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width
              canvas.height = height
            }
            context.drawImage(preview, 0, 0, width, height)
            const pixels = context.getImageData(0, 0, width, height)
            const value = decode(pixels.data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? ''
            const changed = value !== last
            last = value
            if (value && changed) await scanRef.current(value)
          }
        }
        if (active) timer = window.setTimeout(() => void frame(decode), 250)
      } catch {
        cameraUnavailable()
      }
    }

    const start = async () => {
      try {
        if (!context) throw new Error('Camera preview is unavailable.')
        const { default: decode } = await import('jsqr')
        if (!active) return
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
        if (!active) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        preview.srcObject = stream
        stream.getVideoTracks().forEach((track) => track.addEventListener('ended', cameraUnavailable, { once: true }))
        await preview.play()
        void frame(decode)
      } catch {
        cameraUnavailable()
      }
    }

    void start()
    return () => {
      stop()
      stopCamera.current = null
    }
  }, [camera, canScan])

  const cameraSupported = Boolean(navigator.mediaDevices?.getUserMedia)

  return (
    <section className="panel-card attendance-qr-panel" aria-label="QR attendance">
      {canScan && <>
        <p>Scans mark unmarked students Present. Review and save the draft below.</p>
        <div className="attendance-qr-controls">
          <label>QR code
            <input ref={input} value={code} readOnly={busy} autoComplete="off" spellCheck={false}
              onChange={(event) => setCode(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                void scan(event.currentTarget.value)
                setCode('')
              }} />
          </label>
          <button type="button" className="secondary-button" disabled={busy || !code.trim()} onClick={() => {
            void scan(code)
            setCode('')
            input.current?.focus()
          }}>Check QR</button>
          {cameraSupported && (
            <button type="button" className="secondary-button" onClick={() => {
              if (camera) {
                pendingScan.current?.abort()
                stopCamera.current?.()
                setMessage('Camera stopped.')
              }
              setCamera(!camera)
            }}>{camera ? 'Stop camera' : 'Start camera'}</button>
          )}
        </div>
        {!cameraSupported && <p>Camera scanning is unavailable in this browser. Focus the QR code field and use a keyboard scanner, or mark attendance manually.</p>}
        {camera && <video ref={video} muted playsInline width={320} aria-label="QR scanner preview" />}
      </>}
      {canIssue && <p>Create or download a student identity card from Students → open the student → ID Card. Scan that same card here for attendance.</p>}
      <p role="status">{message}</p>
    </section>
  )
}
