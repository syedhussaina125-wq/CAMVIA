import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './lib/supabase'

type Missing = { studentId: string; studentCode: string; name: string; className: string; section: string }
type Credential = Missing & { password: string }
type Failed = Missing & { error: string }
type BulkResultItem = {
  studentId: string
  status: 'created' | 'already_exists' | 'failed'
  signInId?: string
  password?: string
  error?: string
}

export default function StudentAccountBackfillPage() {
  const [running, setRunning] = useState(false)
  const [created, setCreated] = useState<Credential[]>([])
  const [alreadyExisted, setAlreadyExisted] = useState(0)
  const [failed, setFailed] = useState<Failed[]>([])
  const [processed, setProcessed] = useState(0)
  const [message, setMessage] = useState('')
  const started = useRef(false)

  const processBatch = async (
    batch: Missing[],
    issued: Credential[],
    errors: Failed[],
    existedCount: { value: number },
  ) => {
    if (!supabase || !batch.length) return
    const { data, error } = await supabase.functions.invoke<{ results?: BulkResultItem[]; error?: string }>(
      'bulk-create-student-accounts',
      { body: { studentIds: batch.map((s) => s.studentId) } },
    )
    if (error || !data?.results) {
      // Fallback: if bulk-create-student-accounts is not deployed yet, run create-student-account with 10x concurrency
      const queue = [...batch]
      const runNext = async (): Promise<void> => {
        const student = queue.shift()
        if (!student || !supabase) return
        const res = await supabase.functions.invoke<{ signInId: string; password?: string; error?: string }>(
          'create-student-account',
          { body: { studentId: student.studentId, action: 'ensure' } },
        )
        if (res.error || !res.data?.password) {
          errors.push({
            ...student,
            error: res.data?.error || res.error?.message || 'Account already exists or PIN was not returned.',
          })
        } else {
          issued.push({ ...student, password: res.data.password })
        }
        setProcessed((v) => v + 1)
        await runNext()
      }
      await Promise.all(Array.from({ length: Math.min(10, batch.length) }, () => runNext()))
      setCreated([...issued])
      setFailed([...errors])
      return
    }

    const byId = new Map(batch.map((s) => [s.studentId, s]))
    for (const res of data.results) {
      const student = byId.get(res.studentId)
      if (!student) continue
      if (res.status === 'created' && res.password) {
        issued.push({ ...student, password: res.password })
      } else if (res.status === 'already_exists') {
        existedCount.value += 1
      } else {
        errors.push({ ...student, error: res.error || 'Could not create account.' })
      }
    }
    setProcessed((v) => v + batch.length)
    setCreated([...issued])
    setAlreadyExisted(existedCount.value)
    setFailed([...errors])
  }

  const runBackfill = useCallback(async () => {
    if (!supabase || running) return
    setRunning(true)
    setFailed([])
    setProcessed(0)
    setAlreadyExisted(0)
    setMessage('Creating student accounts…')
    const issued: Credential[] = [...created]
    const errors: Failed[] = []
    const existedCount = { value: 0 }
    let cursor: string | null = null
    try {
      while (true) {
        const { data, error } = await (supabase as any).rpc('list_missing_student_accounts', {
          target_after: cursor,
          target_limit: 50,
        })
        if (error) throw error
        const batch = data as Missing[]
        if (!batch?.length) break
        await processBatch(batch, issued, errors, existedCount)
        cursor = batch.at(-1)?.studentId ?? null
        if (batch.length < 50) break
      }
      setMessage(
        `Finished. ${issued.length} accounts created, ${existedCount.value} already existed, ${errors.length} require attention. Download the PIN file before leaving this page.`,
      )
    } catch (error) {
      setMessage(
        `Stopped after ${issued.length} accounts. ${error instanceof Error ? error.message : 'The backfill failed.'} Download the PIN file before leaving this page, then retry.`,
      )
    } finally {
      setRunning(false)
    }
  }, [running, created])

  const retryFailed = useCallback(async () => {
    if (!supabase || running || !failed.length) return
    setRunning(true)
    setMessage('Retrying failed student accounts…')
    const toRetry: Missing[] = failed.map(({ error: _err, ...rest }) => rest)
    const issued: Credential[] = [...created]
    const errors: Failed[] = []
    const existedCount = { value: alreadyExisted }
    setFailed([])
    setProcessed(created.length)
    try {
      const chunks: Missing[][] = []
      for (let i = 0; i < toRetry.length; i += 50) {
        chunks.push(toRetry.slice(i, i + 50))
      }
      await Promise.all(chunks.map((chunk) => processBatch(chunk, issued, errors, existedCount)))
      setMessage(
        `Retry finished. ${issued.length} total created, ${errors.length} still require attention.`,
      )
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Retry failed.')
    } finally {
      setRunning(false)
    }
  }, [running, failed, created, alreadyExisted])

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('start') === '1' && !started.current) {
      started.current = true
      void runBackfill()
    }
  }, [runBackfill])

  function downloadCredentials() {
    if (!created.length) return
    const cell = (value: string) => {
      const prefixed = /^[=+\-@]/u.test(value.trimStart()) ? `'${value}` : value
      return `"${prefixed.replaceAll('"', '""')}"`
    }
    const csv = [
      ['Student ID', 'Name', 'Class', 'Section', '6-digit PIN'],
      ...created.map((item) => [item.studentCode, item.name, item.className, item.section, item.password]),
    ]
      .map((row) => row.map(cell).join(','))
      .join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'student-portal-new-credentials.csv'
    anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <section className="dashboard-page">
      <header className="panel-header">
        <h1>Student Accounts</h1>
        <p className="student-muted">
          Create missing portal accounts in school-wide batches. Passwords appear only during this run.
        </p>
      </header>
      <div className="panel-card" style={{ display: 'grid', gap: '1.25rem' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            className="primary-button"
            style={{ width: 'fit-content' }}
            disabled={running}
            onClick={() => void runBackfill()}
          >
            {running ? 'Creating student accounts…' : 'Create Accounts for All Missing Students'}
          </button>
          {failed.length > 0 && !running && (
            <button
              type="button"
              className="secondary-button"
              style={{ width: 'fit-content' }}
              onClick={() => void retryFailed()}
            >
              Retry Failed ({failed.length})
            </button>
          )}
          {created.length > 0 && (
            <button
              type="button"
              className="secondary-button"
              style={{ width: 'fit-content' }}
              onClick={downloadCredentials}
            >
              Download new login IDs and PINs
            </button>
          )}
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '1.5rem 2.5rem',
            padding: '0.85rem 1rem',
            background: '#f8fafd',
            border: '1px solid #e6edf7',
            borderRadius: '0.6rem',
          }}
        >
          <div>
            <div style={{ fontSize: '0.8rem', color: '#5b6b86' }}>Processed</div>
            <strong style={{ fontSize: '1.25rem', fontVariantNumeric: 'tabular-nums' }}>{processed}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: '#5b6b86' }}>Created</div>
            <strong style={{ fontSize: '1.25rem', fontVariantNumeric: 'tabular-nums' }}>{created.length}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: '#5b6b86' }}>Already existed</div>
            <strong style={{ fontSize: '1.25rem', fontVariantNumeric: 'tabular-nums' }}>{alreadyExisted}</strong>
          </div>
          <div>
            <div style={{ fontSize: '0.8rem', color: '#5b6b86' }}>Failed</div>
            <strong style={{ fontSize: '1.25rem', fontVariantNumeric: 'tabular-nums' }}>{failed.length}</strong>
          </div>
        </div>
        {message && (
          <output style={{ margin: 0, color: '#3b4b68', display: 'block' }}>
            {message}
          </output>
        )}
        {failed.length > 0 && (
          <details>
            <summary>{failed.length} accounts need attention</summary>
            <ul>
              {failed.map((item) => (
                <li key={item.studentId}>
                  {item.studentCode} — {item.name}: {item.error}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  )
}
