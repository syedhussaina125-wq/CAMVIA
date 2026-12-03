import { useEffect, useRef, useState } from 'react'
import { FunctionsHttpError } from '@supabase/supabase-js'
import {
  KeyRound,
  ShieldCheck,
  RefreshCw,
  Copy,
  Check,
  EyeOff,
  AlertCircle,
  ExternalLink,
  Printer,
  Smartphone,
  Lock
} from 'lucide-react'
import { studentAccountClient } from '../services/studentAccounts'
import './StudentAccountPanel.css'

type StudentCredentials = { signInId: string; password?: string }

async function requestAccount(studentId: string, action: 'ensure' | 'reset-password'): Promise<StudentCredentials> {
  if (!studentAccountClient) throw new Error('Student account management is unavailable.')

  const { data, error } = await studentAccountClient.functions.invoke<StudentCredentials>('create-student-account', {
    body: { studentId, action },
  })
  if (error instanceof FunctionsHttpError) {
    const detail = await error.context.json().catch(() => null)
    if (typeof detail?.error === 'string') throw new Error(detail.error)
  }
  if (error || typeof data?.signInId !== 'string' ||
    (action === 'reset-password' && typeof data.password !== 'string')) {
    throw new Error('Could not confirm the student account. Try again.')
  }
  return data
}

export function StudentAccountPanel({
  studentId,
  studentName = 'Student',
  className = '',
  section = ''
}: Readonly<{
  studentId: string
  studentName?: string
  className?: string
  section?: string
}>) {
  const [account, setAccount] = useState<StudentCredentials | null>(null)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState('')
  const [copiedKey, setCopiedKey] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const pending = useRef<{ studentId: string; attempt: number; result: Promise<StudentCredentials> } | null>(null)

  useEffect(() => {
    // Reuse the in-flight request if React reruns the effect during development.
    if (pending.current?.studentId !== studentId || pending.current.attempt !== retry) {
      pending.current = { studentId, attempt: retry, result: requestAccount(studentId, 'ensure') }
    }
    let active = true
    void pending.current.result.then((credentials) => {
      if (active) setAccount(credentials)
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : 'Could not load the student account.')
    })
    return () => { active = false }
  }, [studentId, retry])

  async function resetPassword() {
    if (resetting || !window.confirm('Generate a new password? The current password will stop working immediately.')) return
    setResetting(true)
    setError('')
    try {
      setAccount(await requestAccount(studentId, 'reset-password'))
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not reset the student password.')
    } finally {
      setResetting(false)
    }
  }

  function handleCopy(text: string, key: string) {
    void navigator.clipboard.writeText(text)
    setCopiedKey(key)
    setTimeout(() => setCopiedKey(null), 2000)
  }

  function handlePrintSlip() {
    if (!account) return
    const printWindow = window.open('', '_blank', 'width=520,height=600')
    if (!printWindow) return
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Student Portal Access Slip - ${studentName}</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; padding: 32px; color: #0f172a; line-height: 1.5; }
            .slip { border: 2px dashed #94a3b8; border-radius: 12px; padding: 24px; max-width: 420px; margin: 0 auto; }
            .header { text-align: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 16px; }
            .title { font-size: 18px; font-weight: 700; margin: 0 0 4px; color: #1e293b; }
            .sub { font-size: 13px; color: #64748b; margin: 0; }
            .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f1f5f9; font-size: 14px; }
            .label { color: #64748b; font-weight: 500; }
            .val { font-family: monospace; font-size: 15px; font-weight: 700; color: #0f172a; }
            .highlight { background: #f8fafc; padding: 12px; border-radius: 8px; margin: 16px 0; text-align: center; }
            .instructions { font-size: 12px; color: #64748b; line-height: 1.5; margin-top: 16px; text-align: center; }
          </style>
        </head>
        <body>
          <div class="slip">
            <div class="header">
              <h2 class="title">CAMVIA Student Portal Access</h2>
              <p class="sub">Official Login Credentials Slip</p>
            </div>
            <div class="row"><span class="label">Student Name:</span><span class="val">${studentName}</span></div>
            ${className ? `<div class="row"><span class="label">Class / Section:</span><span class="val">${className} (${section})</span></div>` : ''}
            <div class="row"><span class="label">Sign-In Student ID:</span><span class="val">${account.signInId}</span></div>
            ${account.password ? `<div class="row" style="background: #fffbeb;"><span class="label" style="color: #b45309;">Temporary Password:</span><span class="val" style="color: #b45309;">${account.password}</span></div>` : ''}
            <div class="instructions">
              <p>Navigate to <strong>http://127.0.0.1:5173/login</strong> and choose <strong>Student Sign In</strong>.</p>
              <p>Keep these credentials safe and private.</p>
            </div>
          </div>
          <script>
            window.onload = function() { window.print(); window.close(); }
          </script>
        </body>
      </html>
    `)
    printWindow.document.close()
  }

  return (
    <section className="student-account-card" aria-labelledby="student-account-title">
      <div className="student-account-header">
        <div className="student-account-header-left">
          <div className="student-account-icon-badge">
            <KeyRound size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h2 id="student-account-title" className="student-account-title">Student Portal Account</h2>
              <span className="student-account-status-badge active">
                <ShieldCheck size={13} /> Active
              </span>
            </div>
            <p className="student-account-subtitle">
              Authorize {studentName} to access the self-service Student Portal, digital ID, and notices
            </p>
          </div>
        </div>

        {account && (
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="secondary-button"
              onClick={handlePrintSlip}
              title="Print Login Slip for Student"
              style={{ padding: '0.45rem 0.85rem', fontSize: '0.825rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
            >
              <Printer size={15} /> Print Slip
            </button>
          </div>
        )}
      </div>

      {!account && !error && (
        <div className="student-account-alert-box info">
          <RefreshCw size={18} className="animate-spin" />
          <span>Syncing student portal credentials…</span>
        </div>
      )}

      {account && (
        <>
          <div className="student-account-credentials-grid">
            <div className="student-credential-box">
              <span className="student-credential-label">Sign-In Student ID</span>
              <div className="student-credential-value-wrapper">
                <code className="student-credential-value">{account.signInId}</code>
                <button
                  type="button"
                  className="student-credential-copy-btn"
                  title="Copy Student ID"
                  onClick={() => handleCopy(account.signInId, 'id')}
                >
                  {copiedKey === 'id' ? <Check size={16} color="#059669" /> : <Copy size={16} />}
                </button>
              </div>
            </div>

            {account.password ? (
              <div className="student-credential-box" style={{ borderColor: '#fde68a', background: '#fffbeb' }}>
                <span className="student-credential-label" style={{ color: '#b45309' }}>Generated 6-Digit Password</span>
                <div className="student-credential-value-wrapper">
                  <code className="student-credential-value" style={{ color: '#b45309', background: '#ffffff', borderColor: '#fde68a' }}>
                    {account.password}
                  </code>
                  <button
                    type="button"
                    className="student-credential-copy-btn"
                    title="Copy Password"
                    onClick={() => handleCopy(account.password!, 'pass')}
                  >
                    {copiedKey === 'pass' ? <Check size={16} color="#059669" /> : <Copy size={16} />}
                  </button>
                </div>
              </div>
            ) : (
              <div className="student-credential-box">
                <span className="student-credential-label">Password Security</span>
                <div className="student-credential-value-wrapper" style={{ height: '38px' }}>
                  <span style={{ fontSize: '0.85rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Lock size={15} /> Encrypted &amp; Protected
                  </span>
                </div>
              </div>
            )}
          </div>

          {account.password ? (
            <div className="student-account-alert-box warning">
              <AlertCircle size={20} />
              <div>
                <strong>Single-View Password:</strong> Please note or print this password for the student now. For security reasons, it will be masked after leaving this view.
              </div>
            </div>
          ) : (
            <div className="student-account-portal-guide" style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0.85rem 1.15rem',
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '12px',
              marginBottom: '1.25rem',
              flexWrap: 'wrap',
              gap: '0.75rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <Smartphone size={18} color="#2563eb" />
                <span style={{ fontSize: '0.85rem', color: '#475569' }}>
                  Student Portal is accessible on any device via <strong>Student Sign In</strong>
                </span>
              </div>
              <a
                href="/login"
                target="_blank"
                rel="noreferrer"
                style={{
                  fontSize: '0.825rem',
                  fontWeight: 600,
                  color: '#2563eb',
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                Open Login Page <ExternalLink size={13} />
              </a>
            </div>
          )}

          <div className="student-account-actions">
            {account.password ? (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setAccount({ signInId: account.signInId })}
              >
                <EyeOff size={16} /> Hide Password
              </button>
            ) : (
              <button
                type="button"
                className="secondary-button"
                disabled={resetting}
                onClick={() => void resetPassword()}
              >
                <RefreshCw size={16} className={resetting ? 'animate-spin' : ''} />
                {resetting ? 'Generating…' : 'Generate New Password'}
              </button>
            )}
          </div>
        </>
      )}

      {error && (
        <div className="student-account-alert-box error" style={{ marginTop: '1rem' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {!account && error && (
        <button
          type="button"
          className="secondary-button"
          style={{ marginTop: '0.75rem' }}
          onClick={() => {
            setError('')
            setRetry((value) => value + 1)
          }}
        >
          <RefreshCw size={16} /> Retry
        </button>
      )}
    </section>
  )
}
