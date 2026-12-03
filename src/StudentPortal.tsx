import { useEffect, useState, type SyntheticEvent } from 'react'
import {
  CheckCircle2,
  AlertCircle,
  Save,
  Phone,
  Sparkles,
  ShieldCheck,
  Building2,
  Calendar
} from 'lucide-react'
import NoticesPage from './NoticesPage'
import HomeworkPage from './HomeworkPage'
import TimetablePage from './TimetablePage'
import AssessmentsPage from './AssessmentsPage'
import PortalShell from './PortalShell'
import { StudentIdCardPanel } from './components/StudentIdCardPanel'
import { studentAccountClient } from './services/studentAccounts'
import './components/StudentAccountPanel.css'
import './PortalShell.css'

type StudentAccount = {
  id: string
  studentId: string
  firstName: string
  lastName: string
  className: string
  section: string
  school: string
  preferredName: string
  phone: string
}

export default function StudentPortal({ onLogout }: Readonly<{ onLogout: () => Promise<void> }>) {
  const [section, setSection] = useState<'profile' | 'card' | 'messages' | 'homework' | 'timetable' | 'results'>('profile')
  const [account, setAccount] = useState<StudentAccount | null>(null)
  const [preferredName, setPreferredName] = useState('')
  const [phone, setPhone] = useState('')
  const [loading, setLoading] = useState(true)
  const [retry, setRetry] = useState(0)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!studentAccountClient) return
    const request = new AbortController()
    void studentAccountClient.rpc('get_my_student_account').abortSignal(request.signal).then(({ data, error }) => {
      if (request.signal.aborted) return
      if (error) {
        setError('Could not load your student account. Please try again.')
      } else if (!data) {
        setError('Your student account is unavailable. Contact your school office for help.')
      } else {
        const profile = data as StudentAccount
        setAccount(profile)
        setPreferredName(profile.preferredName)
        setPhone(profile.phone)
      }
      setLoading(false)
    })
    return () => request.abort()
  }, [retry])

  async function save(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!studentAccountClient || saving) return
    setSaving(true)
    setMessage('')
    setError('')
    try {
      const { error } = await studentAccountClient.rpc('update_my_student_account', {
        target_preferred_name: preferredName.trim(),
        target_phone: phone.trim(),
      })
      if (error) throw error
      setPreferredName(preferredName.trim())
      setPhone(phone.trim())
      setMessage('Your profile was updated successfully.')
    } catch {
      setError('Could not save your profile. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const fullName = account ? `${account.firstName} ${account.lastName}` : 'Student'

  return (
    <PortalShell
      role="Student"
      name={fullName}
      school={account?.school ?? 'CAMVIA Student Portal'}
      activeTab={section}
      onTabChange={(tab) => setSection(tab as any)}
      onLogout={() => void onLogout()}
      tabs={[
        { id: 'profile', label: 'My Profile', icon: 'profile' },
        { id: 'card', label: 'Digital ID Card', icon: 'card' },
        { id: 'homework', label: 'Homework', icon: 'homework' },
        { id: 'results', label: 'Report Card', icon: 'homework' },
        { id: 'timetable', label: 'Timetable', icon: 'dashboard' },
        { id: 'messages', label: 'Announcements & Complaints', icon: 'messages' },
      ]}
    >
      {loading && (
        <div className="student-account-alert-box info">
          <span>Loading your student account…</span>
        </div>
      )}

      {error && (
        <div className="student-account-alert-box error">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {!account && !loading && (
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            setError('')
            setLoading(true)
            setRetry((value) => value + 1)
          }}
        >
          Try again
        </button>
      )}

      {account && section === 'profile' && (
        <>
          <div className="parent-kpi-grid">
            <div className="parent-kpi-card">
              <div className="parent-kpi-icon student">
                <ShieldCheck size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">{account.studentId}</div>
                <div className="parent-kpi-label">Official Student Code</div>
              </div>
            </div>

            <div className="parent-kpi-card">
              <div className="parent-kpi-icon attendance">
                <Building2 size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">Class {account.className}</div>
                <div className="parent-kpi-label">Section {account.section}</div>
              </div>
            </div>

            <div className="parent-kpi-card">
              <div className="parent-kpi-icon announcements">
                <Calendar size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">Active</div>
                <div className="parent-kpi-label">Enrollment Status</div>
              </div>
            </div>
          </div>

          <section className="student-profile-details-card">
            <div className="family-section-heading" style={{ justifyContent: 'flex-start', gap: '0.6rem' }}>
              <Sparkles size={20} color="#2563eb" />
              <h2>Personal Information</h2>
            </div>

            <div className="student-profile-info-grid">
              <div className="student-profile-info-item">
                <h4>Full Name</h4>
                <p>{account.firstName} {account.lastName}</p>
              </div>
              <div className="student-profile-info-item">
                <h4>Class &amp; Section</h4>
                <p>{account.className} - Section {account.section}</p>
              </div>
              <div className="student-profile-info-item">
                <h4>School</h4>
                <p>{account.school}</p>
              </div>
            </div>

            <form className="family-profile-form" onSubmit={(event) => void save(event)}>
              <div>
                <label htmlFor="student-preferred-name">
                  Preferred Nickname / Call Name
                </label>
                <input
                  id="student-preferred-name"
                  className="text-input"
                  value={preferredName}
                  maxLength={100}
                  placeholder="e.g. Ali"
                  onChange={(event) => setPreferredName(event.target.value)}
                />
              </div>

              <div>
                <label htmlFor="student-contact-phone">
                  Student Contact Phone
                </label>
                <div className="family-phone-field">
                  <input
                    id="student-contact-phone"
                    type="tel"
                    className="text-input"
                    style={{ paddingLeft: '2.4rem' }}
                    value={phone}
                    maxLength={40}
                    placeholder="0300-1234567"
                    onChange={(event) => setPhone(event.target.value)}
                  />
                  <Phone size={16} color="#64748b" />
                </div>
              </div>

              {message && (
                <div className="student-account-alert-box info">
                  <CheckCircle2 size={16} color="#059669" />
                  <span>{message}</span>
                </div>
              )}

              <div>
                <button
                  type="submit"
                  className="primary-button"
                  disabled={saving}
                >
                  <Save size={16} />
                  {saving ? 'Saving changes…' : 'Save Profile'}
                </button>
              </div>
            </form>
          </section>
        </>
      )}

      {account && section === 'card' && (
        <div className="family-surface">
          <StudentIdCardPanel
            student={{ ...account, status: 'Active' }}
            school={account.school}
            canIssue={false}
          />
        </div>
      )}

      {account && section === 'messages' && (
        <div className="family-surface">
          <NoticesPage studentMode />
        </div>
      )}
      {account && section === 'homework' && <HomeworkPage mode="student" />}
      {account && section === 'results' && <AssessmentsPage mode="student" identity={{ name: `${account.firstName} ${account.lastName}`, studentId: account.studentId, school: account.school, className: account.className, section: account.section }} />}
      {account && section === 'timetable' && <TimetablePage mode="student" />}
    </PortalShell>
  )
}
