import { useEffect, useState, type FormEvent } from 'react'
import {
  Bell,
  AlertTriangle,
  Send,
  CheckCircle2,
  AlertCircle,
  MessageSquare,
  UserCheck
} from 'lucide-react'
import type { SessionUser } from './mockData'
import type { Student } from './studentData'
import { supabase } from './lib/supabase'
import './NoticesPage.css'

type Notice = {
  id: string
  kind: string
  audience: string
  title: string
  body: string
  createdAt: string
  author: string
}

export default function NoticesPage({ user, students, studentMode = false }: Readonly<{
  user?: SessionUser | null
  students?: Student[]
  studentMode?: boolean
}>) {
  const [items, setItems] = useState<Notice[]>([])
  const [kind, setKind] = useState<'ANNOUNCEMENT' | 'COMPLAINT'>(studentMode ? 'COMPLAINT' : 'ANNOUNCEMENT')
  const [audience, setAudience] = useState('SCHOOL')
  const [classKey, setClassKey] = useState('')
  const [recipient, setRecipient] = useState('')
  const [accounts, setAccounts] = useState<Array<{ id: string; name: string }>>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [retry, setRetry] = useState(0)
  const [busy, setBusy] = useState(false)
  const [filterType, setFilterType] = useState<'ALL' | 'ANNOUNCEMENT' | 'COMPLAINT'>('ALL')

  const db = supabase as any
  const classes = (user?.role === 'teacher'
    ? user.teacherAssignments.filter(a => a.active).map(a => ({ campusId: a.campus_id, className: a.class_name, section: a.section }))
    : (students ?? []).map(s => ({ campusId: s.campusId, className: s.className, section: s.section })))
    .filter((entry, index, all) => all.findIndex(other => JSON.stringify(other) === JSON.stringify(entry)) === index)

  const canAnnounce = !studentMode && user?.role !== 'finance'
  const options = kind === 'COMPLAINT'
    ? [{ value: studentMode ? 'CLASS_TEACHER' : 'PRINCIPAL', label: studentMode ? 'My Class Teacher' : 'School Principal' }]
    : user?.role === 'teacher'
      ? [{ value: 'CLASS', label: 'My Assigned Class' }]
      : [
          { value: 'SCHOOL', label: 'Whole School (Campus)' },
          { value: 'FACULTY', label: 'Faculty Members' },
          { value: 'CLASS', label: 'Specific Class' },
          { value: 'ACCOUNT', label: 'Specific Account' }
        ]

  const selectedAudience = options.some(option => option.value === audience) ? audience : options[0].value

  useEffect(() => {
    if (!db) return
    let active = true
    if (user?.role === 'admin' || user?.role === 'principal') {
      void db.rpc('school_notice_recipients').then(({ data }: { data: Array<{ id: string; name: string }> | null }) => {
        if (active) setAccounts(data ?? [])
      })
    }
    void db.rpc('my_school_notices').then(({ data, error }: { data: Notice[]; error: Error | null }) => {
      if (!active) return
      if (error) setError(error.message)
      else setItems(data ?? [])
    })
    return () => { active = false }
  }, [db, retry, user?.role])

  async function send(event: FormEvent) {
    event.preventDefault()
    if (!db || busy) return
    setBusy(true)
    setError('')
    setMessage('')
    const chosenClass = classes.find(entry => JSON.stringify(entry) === classKey)
    try {
      const { error } = await db.rpc('send_school_notice', {
        target_kind: kind,
        target_audience: selectedAudience,
        target_title: title.trim(),
        target_body: body.trim(),
        target_campus: selectedAudience === 'CLASS' ? chosenClass?.campusId ?? null : null,
        target_class: selectedAudience === 'CLASS' ? chosenClass?.className ?? null : null,
        target_section: selectedAudience === 'CLASS' ? chosenClass?.section ?? null : null,
        target_recipient: selectedAudience === 'ACCOUNT' ? recipient || null : null,
      })
      if (error) {
        setError(error.message)
      } else {
        setTitle('')
        setBody('')
        setMessage(kind === 'COMPLAINT' ? 'Complaint delivered successfully.' : 'Announcement posted successfully.')
        setRetry(value => value + 1)
      }
    } catch {
      setError('Could not deliver the message. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const filteredItems = items.filter(item => {
    if (filterType === 'ALL') return true
    return item.kind === filterType
  })

  return (
    <div className="notices-container">
      {!studentMode && (
        <div className="notices-header">
          <div className="notices-header-left">
            <div className="notices-header-icon">
              <MessageSquare size={22} />
            </div>
            <div>
              <h1 className="notices-header-title">Announcements &amp; Complaints</h1>
              <p className="notices-header-sub">Broadcast institutional notices, class announcements, or lodge confidential complaints</p>
            </div>
          </div>
        </div>
      )}

      <div className="notices-layout">
        <section className="notices-compose-card">
          <h2 className="notices-compose-title">
            {kind === 'COMPLAINT' ? <AlertTriangle size={18} color="#dc2626" /> : <Bell size={18} color="#2563eb" />}
            {studentMode ? 'Lodge Complaint to Teacher' : (kind === 'COMPLAINT' ? 'Lodge a Complaint' : 'Publish Announcement')}
          </h2>

          <form onSubmit={event => void send(event)}>
            {!studentMode && user?.role === 'teacher' && (
              <div className="notices-type-selector">
                <button
                  type="button"
                  className={`notices-type-btn ${kind === 'ANNOUNCEMENT' ? 'active announcement' : ''}`}
                  onClick={() => setKind('ANNOUNCEMENT')}
                >
                  <Bell size={15} /> Announcement
                </button>
                <button
                  type="button"
                  className={`notices-type-btn ${kind === 'COMPLAINT' ? 'active complaint' : ''}`}
                  onClick={() => setKind('COMPLAINT')}
                >
                  <AlertTriangle size={15} /> Complaint
                </button>
              </div>
            )}

            <div className="notices-form-group">
              <label className="notices-form-label">
                Recipient Audience
              </label>
              <select
                className="notices-select"
                value={selectedAudience}
                onChange={event => setAudience(event.target.value)}
              >
                {options.map(option => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
            </div>

            {selectedAudience === 'CLASS' && (
              <div className="notices-form-group">
                <label className="notices-form-label">
                  Target Class &amp; Section
                </label>
                <select
                  required
                  className="notices-select"
                  value={classKey}
                  onChange={event => setClassKey(event.target.value)}
                >
                  <option value="">Select target class…</option>
                  {classes.map(entry => (
                    <option key={JSON.stringify(entry)} value={JSON.stringify(entry)}>
                      Class {entry.className} (Section {entry.section})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {selectedAudience === 'ACCOUNT' && (
              <div className="notices-form-group">
                <label className="notices-form-label">
                  Specific Recipient
                </label>
                <select
                  required
                  className="notices-select"
                  value={recipient}
                  onChange={event => setRecipient(event.target.value)}
                >
                  <option value="">Select recipient account…</option>
                  {accounts.map(p => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="notices-form-group">
              <label className="notices-form-label">
                Subject
              </label>
              <input
                required
                className="notices-input"
                placeholder={kind === 'COMPLAINT' ? 'Reason or summary of issue…' : 'e.g. Annual Sports Day schedule'}
                maxLength={160}
                value={title}
                onChange={event => setTitle(event.target.value)}
              />
            </div>

            <div className="notices-form-group">
              <label className="notices-form-label">
                Message Body
              </label>
              <textarea
                required
                className="notices-textarea"
                placeholder="Write your message here…"
                maxLength={4000}
                rows={5}
                value={body}
                onChange={event => setBody(event.target.value)}
              />
            </div>

            {message && (
              <div className="student-account-alert-box info" style={{ padding: '0.65rem 0.85rem', marginBottom: '1rem' }}>
                <CheckCircle2 size={16} color="#059669" />
                <span style={{ color: '#059669', fontWeight: 600 }}>{message}</span>
              </div>
            )}

            {error && (
              <div className="student-account-alert-box error" style={{ padding: '0.65rem 0.85rem', marginBottom: '1rem' }}>
                <AlertCircle size={16} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="primary-button"
              disabled={busy || (!canAnnounce && kind === 'ANNOUNCEMENT')}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
            >
              <Send size={16} />
              {busy ? 'Sending message…' : (kind === 'COMPLAINT' ? 'Lodge Complaint' : 'Publish Notice')}
            </button>
          </form>
        </section>

        <section className="notices-feed-card">
          <div className="notices-feed-header">
            <h2 className="notices-feed-title">
              Recent Notices &amp; Feed
            </h2>
            <div className="notices-filter-pills">
              <button
                type="button"
                className={`notices-filter-pill ${filterType === 'ALL' ? 'active' : ''}`}
                onClick={() => setFilterType('ALL')}
              >
                All ({items.length})
              </button>
              <button
                type="button"
                className={`notices-filter-pill ${filterType === 'ANNOUNCEMENT' ? 'active' : ''}`}
                onClick={() => setFilterType('ANNOUNCEMENT')}
              >
                Announcements
              </button>
              <button
                type="button"
                className={`notices-filter-pill ${filterType === 'COMPLAINT' ? 'active' : ''}`}
                onClick={() => setFilterType('COMPLAINT')}
              >
                Complaints
              </button>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <div className="notice-empty-state">
              <Bell size={36} style={{ margin: '0 auto 0.75rem', opacity: 0.4 }} />
              <p style={{ margin: 0, fontWeight: 500 }}>No notices or complaints found.</p>
            </div>
          ) : (
            <div className="notices-list">
              {filteredItems.map(item => (
                <article
                  key={item.id}
                  className={`notice-card-item ${item.kind === 'COMPLAINT' ? 'complaint' : 'announcement'}`}
                >
                  <div className="notice-item-meta">
                    <span className={`notice-badge ${item.kind === 'COMPLAINT' ? 'complaint' : 'announcement'}`}>
                      {item.kind === 'COMPLAINT' ? <AlertTriangle size={12} /> : <Bell size={12} />}
                      {item.kind === 'COMPLAINT' ? 'Complaint' : 'Announcement'}
                    </span>
                    <span className="notice-item-date">
                      {new Date(item.createdAt).toLocaleDateString('en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
                    </span>
                  </div>
                  <h3 className="notice-item-title">{item.title}</h3>
                  <p className="notice-item-body">{item.body}</p>
                  <div className="notice-item-author">
                    <UserCheck size={14} />
                    <span>Posted by: <strong>{item.author}</strong></span>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
