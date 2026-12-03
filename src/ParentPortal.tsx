import PortalShell from './PortalShell'
import { useEffect, useState } from 'react'
import {
  CalendarCheck2,
  GraduationCap,
  Bell,
  CheckCircle2,
  Clock,
  XCircle,
  TrendingUp
} from 'lucide-react'
import { supabase } from './lib/supabase'
import NoticesPage from './NoticesPage'
import HomeworkPage from './HomeworkPage'
import TimetablePage from './TimetablePage'
import AssessmentsPage from './AssessmentsPage'
import './PortalShell.css'

type Attendance = { date: string; status: string }
type Announcement = { id: string; title: string; body: string; date: string }
type Dashboard = {
  studentId: string
  name: string
  school: string
  className: string
  section: string
  attendance: Attendance[]
  announcements: Announcement[]
}

export default function ParentPortal({ onLogout }: Readonly<{ onLogout: () => Promise<void> }>) {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState<'dashboard' | 'notices' | 'homework' | 'timetable' | 'results'>('dashboard')

  useEffect(() => {
    if (!supabase) return
    let active = true
    void (supabase as any).rpc('get_parent_dashboard').then(({ data, error }: { data: Dashboard | null; error: Error | null }) => {
      if (!active) return
      if (error || !data) setError('Could not load the parent dashboard. Please try again.')
      else setDashboard(data)
    })
    return () => { active = false }
  }, [])

  const present = dashboard?.attendance.filter(record => record.status === 'PRESENT' || record.status === 'LATE').length ?? 0
  const late = dashboard?.attendance.filter(record => record.status === 'LATE').length ?? 0
  const absent = dashboard?.attendance.filter(record => record.status === 'ABSENT').length ?? 0
  const total = dashboard?.attendance.length ?? 0
  const attendanceRate = total ? Math.round((100 * present) / total) : 0

  return (
    <PortalShell
      role="Parent"
      name={dashboard?.name ? `Parent of ${dashboard.name}` : 'Parent Portal'}
      school={dashboard?.school ?? 'CAMVIA Partner School'}
      activeTab={activeTab}
      onTabChange={(tab) => setActiveTab(tab as any)}
      onLogout={() => void onLogout()}
      tabs={[
        { id: 'dashboard', label: 'Student Dashboard', icon: 'dashboard' },
        { id: 'notices', label: 'Announcements & Complaints', icon: 'messages' },
        { id: 'homework', label: 'Homework', icon: 'homework' },
        { id: 'results', label: 'Report Card', icon: 'homework' },
        { id: 'timetable', label: 'Timetable', icon: 'dashboard' },
      ]}
    >
      {error && (
        <div className="student-account-alert-box error">
          <span>{error}</span>
        </div>
      )}

      {!dashboard && !error && (
        <div className="student-account-alert-box info">
          <span>Loading student report &amp; academic progress…</span>
        </div>
      )}

      {dashboard && activeTab === 'dashboard' && (
        <>
          <div className="parent-kpi-grid">
            <div className="parent-kpi-card">
              <div className="parent-kpi-icon student">
                <GraduationCap size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">{dashboard.name}</div>
                <div className="parent-kpi-label">Class {dashboard.className} ({dashboard.section}) · ID: {dashboard.studentId}</div>
              </div>
            </div>

            <div className="parent-kpi-card">
              <div className="parent-kpi-icon attendance">
                <CalendarCheck2 size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">{attendanceRate}%</div>
                <div className="parent-kpi-label">90-Day Attendance Rate</div>
              </div>
            </div>

            <div className="parent-kpi-card">
              <div className="parent-kpi-icon announcements">
                <Bell size={24} />
              </div>
              <div>
                <div className="parent-kpi-val">{dashboard.announcements.length}</div>
                <div className="parent-kpi-label">Active School Notices</div>
              </div>
            </div>
          </div>

          <section className="panel-card student-portal-profile family-surface">
            <div className="family-section-heading">
              <div className="family-section-title">
                <TrendingUp size={20} color="#059669" />
                <h2>Attendance Summary (Last 90 Days)</h2>
              </div>
              <span className="family-section-meta">
                {present} Present · {late} Late · {absent} Absent
              </span>
            </div>

            <p className="family-supporting-text">
              Overall consistency: <strong>{present}</strong> of <strong>{total}</strong> recorded school days.
            </p>

            <div className="parent-attendance-progress-bar">
              <div
                className="parent-attendance-progress-fill"
                style={{ width: `${attendanceRate}%` }}
              />
            </div>

            <h3 className="family-subsection-title">
              Recent Session Records
            </h3>

            {dashboard.attendance.length === 0 ? (
              <p className="family-empty-text">No attendance records found for this period.</p>
            ) : (
              <ul className="parent-attendance-history-list">
                {dashboard.attendance.slice(0, 16).map(record => {
                  const isPresent = record.status === 'PRESENT'
                  const isLate = record.status === 'LATE'
                  return (
                    <li
                      key={record.date}
                      className={`parent-attendance-badge ${isPresent ? 'present' : isLate ? 'late' : 'absent'}`}
                    >
                      <span className="family-attendance-date">{record.date}</span>
                      <span className="family-attendance-status">
                        {isPresent ? (
                          <><CheckCircle2 size={13} color="#10b981" /> Present</>
                        ) : isLate ? (
                          <><Clock size={13} color="#f59e0b" /> Late</>
                        ) : (
                          <><XCircle size={13} color="#ef4444" /> Absent</>
                        )}
                      </span>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="panel-card student-portal-profile family-surface">
            <div className="family-section-heading">
              <div className="family-section-title">
                <Bell size={20} color="#2563eb" />
                <h2>School Broadcasts &amp; Circulars</h2>
              </div>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setActiveTab('notices')}
              >
                View Notice Board
              </button>
            </div>

            {dashboard.announcements.length === 0 ? (
              <p className="family-empty-text">No recent school announcements.</p>
            ) : (
              <div className="family-notice-list">
                {dashboard.announcements.slice(0, 5).map(item => (
                  <article key={item.id} className="notice-card-item announcement">
                    <div className="notice-item-meta">
                      <span className="notice-badge announcement">Notice</span>
                      <span className="notice-item-date">{new Date(item.date).toLocaleDateString()}</span>
                    </div>
                    <h3 className="notice-item-title">{item.title}</h3>
                    <p className="notice-item-body">{item.body}</p>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {dashboard && activeTab === 'notices' && (
        <div className="family-surface">
          <NoticesPage studentMode />
        </div>
      )}
      {dashboard && activeTab === 'homework' && <HomeworkPage mode="parent" />}
      {dashboard && activeTab === 'results' && <AssessmentsPage mode="parent" identity={{ name: dashboard.name, studentId: dashboard.studentId, school: dashboard.school, className: dashboard.className, section: dashboard.section }} />}
      {dashboard && activeTab === 'timetable' && <TimetablePage mode="parent" />}
    </PortalShell>
  )
}
