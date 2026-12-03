import { useEffect, useMemo, useState, type FormEvent } from 'react'
import type { SessionUser } from './mockData'
import { attachHomeworkFile, createHomework, homeworkFileUrl, listHomework, listHomeworkSubmissions, removeUnusedHomeworkFile, reviewHomework, setHomeworkArchived, submitHomework, updateHomework, uploadHomeworkFile, type HomeworkAssignment, type HomeworkStudentRow } from './services/homework'
import './HomeworkPage.css'

type Mode = 'staff' | 'student' | 'parent'
type Choice = { campusId: string; className: string; section: string; subject: string }

export default function HomeworkPage({ mode, user }: Readonly<{ mode: Mode; user?: SessionUser }>) {
  const [items, setItems] = useState<HomeworkAssignment[]>([])
  const [selected, setSelected] = useState('')
  const [rows, setRows] = useState<HomeworkStudentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [refresh, setRefresh] = useState(0)
  const [choice, setChoice] = useState('')
  const [title, setTitle] = useState('')
  const [instructions, setInstructions] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [assignmentFile, setAssignmentFile] = useState<File | null>(null)
  const [allowLate, setAllowLate] = useState(true)
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editInstructions, setEditInstructions] = useState('')
  const [editDueAt, setEditDueAt] = useState('')
  const [editAllowLate, setEditAllowLate] = useState(true)
  const [editFile, setEditFile] = useState<File | null>(null)
  const [removeFile, setRemoveFile] = useState(false)
  const [response, setResponse] = useState('')
  const [submissionFile, setSubmissionFile] = useState<File | null>(null)
  const [reviewDrafts, setReviewDrafts] = useState<Record<string, { feedback: string; score: string }>>({})

  const choices = useMemo(() => {
    if (!user || user.role !== 'teacher') return [] as Choice[]
    const entries: Choice[] = [
      ...user.teacherAssignments.filter((scope) => scope.active).map((scope) => ({ campusId: scope.campus_id, className: scope.class_name, section: scope.section, subject: 'General' })),
      ...(user.subjectAssignments ?? []).filter((scope) => scope.active).map((scope) => ({ campusId: scope.campus_id, className: scope.class_name, section: scope.section, subject: scope.subject_name })),
    ]
    return entries.filter((item, index) => entries.findIndex((other) => JSON.stringify(other) === JSON.stringify(item)) === index)
  }, [user])
  const current = items.find((item) => item.id === selected)
  const visibleItems = mode === 'staff' ? items.filter((item) => Boolean(item.archivedAt) === showArchived) : items.filter((item) => !item.archivedAt)
  const canEditCurrent = mode === 'staff' && user?.role === 'teacher' && current?.authorId === user.authUserId && !current.archivedAt
  const canArchiveCurrent = mode === 'staff' && current && (user?.role === 'admin' || user?.role === 'principal' || current.authorId === user?.authUserId)
  const submissionClosed = Boolean(current?.mySubmission?.reviewedAt || (current?.isLate && !current.allowLate))

  useEffect(() => {
    let active = true
    void listHomework().then((result) => {
      if (active) { setItems(result ?? []); setLoading(false); setError('') }
    }).catch((loadError: unknown) => {
      if (active) { setError(loadError instanceof Error ? loadError.message : 'Could not load homework.'); setLoading(false) }
    })
    return () => { active = false }
  }, [refresh])

  useEffect(() => {
    if (!selected || mode !== 'staff') return
    let active = true
    void listHomeworkSubmissions(selected).then((result) => {
      if (active) setRows(result ?? [])
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Could not load submissions.')
    })
    return () => { active = false }
  }, [selected, mode, refresh])

  async function openFile(path: string) {
    const tab = window.open('', '_blank')
    try {
      const url = await homeworkFileUrl(path)
      if (tab) { tab.opener = null; tab.location.href = url }
      else window.location.assign(url)
    } catch (fileError) {
      tab?.close()
      setError(fileError instanceof Error ? fileError.message : 'Could not open file.')
    }
  }

  async function create(event: FormEvent) {
    event.preventDefault()
    const target = choices.find((item) => JSON.stringify(item) === choice)
    if (!target || !user) return
    setBusy(true); setError(''); setNotice('')
    try {
      const id = await createHomework({ ...target, title: title.trim(), instructions: instructions.trim(), dueAt: new Date(dueAt).toISOString(), allowLate })
      if (assignmentFile) {
        let uploadedPath: string | null = null
        try {
          uploadedPath = await uploadHomeworkFile('assignments', id, user.authUserId, assignmentFile)
          await attachHomeworkFile(id, uploadedPath)
        } catch (uploadError) {
          if (uploadedPath) await removeUnusedHomeworkFile(uploadedPath).catch(() => undefined)
          setError(uploadError instanceof Error ? `Homework was posted, but the file failed: ${uploadError.message}. Open the assignment to add it.` : 'Homework was posted, but the file failed. Open the assignment to add it.')
          setSelected(id)
          setRefresh((value) => value + 1)
          return
        }
      }
      setTitle(''); setInstructions(''); setDueAt(''); setAssignmentFile(null); setChoice(''); setAllowLate(true)
      setNotice('Homework posted.')
      setRefresh((value) => value + 1)
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'Could not post homework.')
    } finally { setBusy(false) }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!current) return
    setBusy(true); setError(''); setNotice('')
    let uploadedPath: string | null = null
    try {
      const { data } = await (await import('./lib/supabase')).supabase!.auth.getUser()
      if (!data.user) throw new Error('Sign in again to submit homework.')
      const path = submissionFile ? (uploadedPath = await uploadHomeworkFile('submissions', current.id, data.user.id, submissionFile)) : current.mySubmission?.attachmentPath ?? null
      await submitHomework(current.id, response.trim(), path)
      setSubmissionFile(null); setNotice('Homework submitted.')
      setRefresh((value) => value + 1)
    } catch (submitError) { if (uploadedPath) await removeUnusedHomeworkFile(uploadedPath).catch(() => undefined); setError(submitError instanceof Error ? submitError.message : 'Could not submit homework.') }
    finally { setBusy(false) }
  }

  async function review(studentId: string) {
    if (!current) return
    setBusy(true); setError(''); setNotice('')
    try {
      const existing = rows.find((row) => row.studentId === studentId)
      const draft = reviewDrafts[studentId] ?? { feedback: existing?.feedback ?? '', score: String(existing?.score ?? '') }
      const parsedScore = draft.score.trim() ? Number(draft.score) : null
      if (parsedScore !== null && (!Number.isInteger(parsedScore) || parsedScore < 0 || parsedScore > 100)) throw new Error('Score must be from 0 to 100.')
      await reviewHomework(current.id, studentId, draft.feedback.trim(), parsedScore)
      setReviewDrafts((current) => { const next = { ...current }; delete next[studentId]; return next })
      setNotice('Review saved.'); setRefresh((value) => value + 1)
    } catch (reviewError) { setError(reviewError instanceof Error ? reviewError.message : 'Could not save review.') }
    finally { setBusy(false) }
  }

  function startEdit(item: HomeworkAssignment) {
    setEditing(true)
    setEditTitle(item.title)
    setEditInstructions(item.instructions)
    const local = new Date(new Date(item.dueAt).getTime() - new Date(item.dueAt).getTimezoneOffset() * 60000)
    setEditDueAt(local.toISOString().slice(0, 16))
    setEditAllowLate(item.allowLate)
    setEditFile(null)
    setRemoveFile(false)
  }
  async function saveEdit(event: FormEvent) {
    event.preventDefault()
    if (!current || !user) return
    setBusy(true); setError(''); setNotice('')
    let uploadedPath: string | null = null
    try {
      let path = removeFile ? null : current.attachmentPath
      if (editFile) path = uploadedPath = await uploadHomeworkFile('assignments', current.id, user.authUserId, editFile)
      await updateHomework(current.id, { title: editTitle.trim(), instructions: editInstructions.trim(), dueAt: new Date(editDueAt).toISOString(), allowLate: editAllowLate, attachmentPath: path })
      setEditing(false); setEditFile(null); setNotice('Homework updated.'); setRefresh((value) => value + 1)
    } catch (editError) { if (uploadedPath) await removeUnusedHomeworkFile(uploadedPath).catch(() => undefined); setError(editError instanceof Error ? editError.message : 'Could not update homework.') }
    finally { setBusy(false) }
  }
  async function toggleArchive(item: HomeworkAssignment) {
    if (!window.confirm(item.archivedAt ? 'Restore this homework?' : 'Withdraw this homework from students? Submissions will be kept.')) return
    setBusy(true); setError(''); setNotice('')
    try {
      await setHomeworkArchived(item.id, !item.archivedAt)
      setSelected(''); setEditing(false)
      setNotice(item.archivedAt ? 'Homework restored.' : 'Homework withdrawn.')
      setRefresh((value) => value + 1)
    } catch (archiveError) { setError(archiveError instanceof Error ? archiveError.message : 'Could not change homework status.') }
    finally { setBusy(false) }
  }
  function exportCsv() {
    if (!current || !rows.length) return
    const quote = (value: unknown) => {
      const cell = String(value ?? '')
      return `"${(/^[=+\-@]/u.test(cell.trimStart()) ? `'${cell}` : cell).replaceAll('"', '""')}"`
    }
    const csv = [['Student ID','Student name','Status','Submitted at','Score','Feedback'], ...rows.map((row) => [row.studentCode,row.studentName,row.submittedAt ? (new Date(row.submittedAt) > new Date(current.dueAt) ? 'Late' : 'Submitted') : 'Missing',row.submittedAt ?? '',row.score ?? '',row.feedback ?? ''])].map((line) => line.map(quote).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url; link.download = `homework-${current.title.replace(/[^a-z0-9_-]/gi, '-')}.csv`; link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="homework-page">
    <header className="homework-heading"><div><h1>Homework</h1><p>{mode === 'staff' ? 'Post work, track submissions, and review your classes.' : mode === 'parent' ? 'View assignments and progress for your child.' : 'View assignments and submit your work.'}</p></div><span>{items.length} assignments</span></header>
    {error ? <p className="communication-feedback error" role="alert">{error}</p> : null}
    {notice ? <p className="communication-feedback success" role="status">{notice}</p> : null}
    {loading ? <p>Loading homework…</p> : null}
    {mode === 'staff' && user?.role === 'teacher' && <form className="homework-card homework-form" onSubmit={(event) => void create(event)}>
      <h2>Post homework</h2>
      <label>Class and subject<select required value={choice} onChange={(event) => setChoice(event.target.value)}><option value="">Select assigned class and subject</option>{choices.map((item) => <option key={JSON.stringify(item)} value={JSON.stringify(item)}>{item.className}-{item.section} · {item.subject}</option>)}</select></label>
      {!choices.length ? <p>No teaching assignments are available for your account.</p> : null}
      <label>Title<input required maxLength={160} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label>Instructions<textarea maxLength={10000} rows={4} value={instructions} onChange={(event) => setInstructions(event.target.value)} /></label>
      <label>Due date and time<input required type="datetime-local" value={dueAt} onChange={(event) => setDueAt(event.target.value)} /></label>
      <label className="homework-check"><input type="checkbox" checked={allowLate} onChange={(event) => setAllowLate(event.target.checked)} /> Allow late submissions</label>
      <label>Attachment (optional)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={(event) => setAssignmentFile(event.target.files?.[0] ?? null)} /></label>
      <button className="primary-button" disabled={busy || !choices.length}>Post homework</button>
    </form>}
    {mode === 'staff' ? <div className="homework-tabs"><button type="button" className={!showArchived ? 'active' : ''} onClick={() => { setShowArchived(false); setSelected('') }}>Active</button><button type="button" className={showArchived ? 'active' : ''} onClick={() => { setShowArchived(true); setSelected('') }}>Withdrawn</button></div> : null}
    <div className="homework-layout">
      <div className="homework-list">{!loading && !visibleItems.length ? <div className="homework-card">{showArchived ? 'No withdrawn homework.' : 'No homework posted yet.'}</div> : visibleItems.map((item) => {
        const late = item.isLate
        return <button type="button" className={`homework-card homework-list-item ${selected === item.id ? 'is-selected' : ''}`} key={item.id} onClick={() => { setSelected(item.id); setRows([]); setEditing(false); setSubmissionFile(null); setResponse(item.mySubmission?.responseText ?? ''); setReviewDrafts({}) }}>
          <span className="homework-label">{item.subject} · {item.className}-{item.section}</span><strong>{item.title}</strong>
          <small>Due {new Date(item.dueAt).toLocaleString()} {late ? '· Past due' : ''}</small>
          {item.archivedAt ? <small>Withdrawn</small> : null}
          {mode === 'staff' ? <small>{item.submissionCount} of {item.studentCount} submitted</small> : <small>{item.mySubmission ? 'Submitted' : 'Not submitted'}</small>}
        </button>
      })}</div>
      {current && <article className="homework-card homework-detail">
        <span className="homework-label">{current.subject} · {current.className}-{current.section}</span><h2>{current.title}</h2>
        <p>Due {new Date(current.dueAt).toLocaleString()}</p><p className="homework-instructions">{current.instructions || 'No further instructions.'}</p>
        <p>{current.allowLate ? 'Late submissions are accepted.' : 'Submissions close at the due date.'}</p>
        {current.attachmentPath && <button type="button" className="secondary-button compact-button" onClick={() => void openFile(current.attachmentPath!)}>Open assignment file</button>}
        {canArchiveCurrent ? <div className="homework-actions">{canEditCurrent ? <button type="button" className="secondary-button compact-button" onClick={() => startEdit(current)}>Edit homework</button> : null}<button type="button" className="secondary-button compact-button" disabled={busy} onClick={() => void toggleArchive(current)}>{current.archivedAt ? 'Restore homework' : 'Withdraw homework'}</button></div> : null}
        {editing && canEditCurrent ? <form className="homework-form homework-edit" onSubmit={(event) => void saveEdit(event)}><h3>Edit homework</h3><label>Title<input required maxLength={160} value={editTitle} onChange={(event) => setEditTitle(event.target.value)} /></label><label>Instructions<textarea rows={4} maxLength={10000} value={editInstructions} onChange={(event) => setEditInstructions(event.target.value)} /></label><label>Due date and time<input required type="datetime-local" value={editDueAt} onChange={(event) => setEditDueAt(event.target.value)} /></label><label className="homework-check"><input type="checkbox" checked={editAllowLate} onChange={(event) => setEditAllowLate(event.target.checked)} /> Allow late submissions</label><label>Replace attachment<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={(event) => setEditFile(event.target.files?.[0] ?? null)} /></label>{current.attachmentPath ? <label className="homework-check"><input type="checkbox" checked={removeFile} onChange={(event) => setRemoveFile(event.target.checked)} /> Remove current attachment</label> : null}<div className="homework-actions"><button className="primary-button" disabled={busy}>Save changes</button><button type="button" className="secondary-button" onClick={() => setEditing(false)}>Cancel</button></div></form> : null}
        {mode === 'student' && !submissionClosed && <form className="homework-form" onSubmit={(event) => void submit(event)}>
          <h3>{current.mySubmission ? 'Update my submission' : 'Submit homework'}</h3>
          <label>Written response<textarea rows={5} maxLength={10000} value={response} onChange={(event) => setResponse(event.target.value)} /></label>
          <label>File (optional)<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx" onChange={(event) => setSubmissionFile(event.target.files?.[0] ?? null)} /></label>
          {current.mySubmission?.attachmentPath && <button type="button" className="secondary-button compact-button" onClick={() => void openFile(current.mySubmission!.attachmentPath!)}>Open my file</button>}
          <button className="primary-button" disabled={busy || (!response.trim() && !submissionFile && !current.mySubmission?.attachmentPath)}>Submit</button>
        </form>}
        {mode === 'student' && submissionClosed ? <p role="status">{current.mySubmission?.reviewedAt ? 'Your submission has been reviewed and can no longer be changed.' : 'The due date has passed and late submissions are closed.'}</p> : null}
        {mode !== 'staff' && current.mySubmission && <div className="homework-review"><h3>My result</h3><p>Submitted {new Date(current.mySubmission.submittedAt).toLocaleString()}</p><p>{current.mySubmission.reviewedAt ? 'Reviewed' : 'Waiting for review'}</p>{current.mySubmission.score !== null && <p>Score: {current.mySubmission.score}/100</p>}{current.mySubmission.feedback && <p>{current.mySubmission.feedback}</p>}</div>}
        {mode === 'staff' && <div className="homework-submissions"><div className="homework-actions"><h3>Class submissions</h3><button type="button" className="secondary-button compact-button" disabled={!rows.length} onClick={exportCsv}>Export CSV</button></div>{rows.map((row) => <div className="homework-student" key={row.studentId}><strong>{row.studentName} <small>({row.studentCode})</small></strong><span>{row.submittedAt ? `${new Date(row.submittedAt) > new Date(current.dueAt) ? 'Late' : 'Submitted'} · ${new Date(row.submittedAt).toLocaleString()}` : 'Missing'}</span>{row.responseText && <p>{row.responseText}</p>}{row.attachmentPath && <button type="button" className="secondary-button compact-button" onClick={() => void openFile(row.attachmentPath!)}>Open file</button>}{row.reviewedAt && <p>Score {row.score ?? '—'} · {row.feedback || 'Reviewed'}</p>}{row.submittedAt && user?.authUserId === current.authorId && <form className="homework-review-form" onSubmit={(event) => { event.preventDefault(); void review(row.studentId) }}><input aria-label={`Feedback for ${row.studentName}`} placeholder="Feedback" maxLength={5000} value={reviewDrafts[row.studentId]?.feedback ?? row.feedback ?? ''} onChange={(event) => setReviewDrafts((current) => ({ ...current, [row.studentId]: { feedback: event.target.value, score: current[row.studentId]?.score ?? String(row.score ?? '') } }))} /><input aria-label={`Score for ${row.studentName}`} type="number" min={0} max={100} placeholder="Score / 100" value={reviewDrafts[row.studentId]?.score ?? String(row.score ?? '')} onChange={(event) => setReviewDrafts((current) => ({ ...current, [row.studentId]: { feedback: current[row.studentId]?.feedback ?? row.feedback ?? '', score: event.target.value } }))} /><button type="submit" className="secondary-button compact-button" disabled={busy}>Save review</button></form>}</div>)}</div>}
      </article>}
    </div>
  </section>
}
