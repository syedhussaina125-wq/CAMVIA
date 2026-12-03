import { useState, type FormEvent } from 'react'
import { getAttendanceCounts, type AttendanceState } from './attendanceData'
import type { SessionUser } from './mockData'
import { fetchAttendanceState, getAttendanceErrorMessage } from './services/attendance'
import { fetchStudentCampusOptions, type StudentCampusOption } from './services/students'
import { exportToCsv } from './services/buddyExport'
import { addCalendarDays, schoolDateKey } from './utils/schoolTimezone'
import { supabase } from './lib/supabase'

type ExamSummary = { id: string; date: string; title: string; className: string; section: string; subject: string; maximumScore: number; published: boolean; marked: number; absent: number; averagePercent: number | null }

export function ReportsPage({ user }: { user: SessionUser }) {
  const today = schoolDateKey(user.schoolTimezone)
  const [from, setFrom] = useState(addCalendarDays(today, -6))
  const [through, setThrough] = useState(today)
  const [campusId, setCampusId] = useState('')
  const [campuses, setCampuses] = useState<StudentCampusOption[]>([])
  const [className, setClassName] = useState('')
  const [result, setResult] = useState<AttendanceState | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reportType, setReportType] = useState<'attendance' | 'exams'>('attendance')
  const [exams, setExams] = useState<ExamSummary[]>([])
  const campusNames = new Map(campuses.map((campus) => [campus.id, campus.name]))
  const campusLabel = (id: string) => campusNames.get(id) ?? id
  const campusIds = [...new Set(result?.sessions.map((session) => session.campusId))]
  const campusSessions = result?.sessions.filter((session) => !campusId || session.campusId === campusId) ?? []
  const classes = [...new Set(campusSessions.map((session) => session.className))].sort()
  const sessions = campusSessions.filter((session) => !className || session.className === className)
  const recordsBySession = new Map<string, AttendanceState['records']>()
  for (const record of result?.records ?? []) {
    const records = recordsBySession.get(record.sessionId) ?? []
    records.push(record)
    recordsBySession.set(record.sessionId, records)
  }
  const rows = sessions.map((session) => {
    const counts = getAttendanceCounts(recordsBySession.get(session.id) ?? [])
    return [session.date, campusLabel(session.campusId), session.className, session.section, counts.present, counts.absent, counts.late]
  })
  const columns = ['Date', 'Campus', 'Class', 'Section', 'Present', 'Absent', 'Late']

  async function showExams() {
    setReportType('exams'); setLoading(true); setError('')
    const { data, error: failure } = await (supabase as any).rpc('assessment_report_summary')
    if (failure) setError(failure.message)
    else setExams(data ?? [])
    setLoading(false)
  }

  async function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setResult(null)
    setError('')
    if (through < from || through > today || through > addCalendarDays(from, 30)) {
      setError('Choose a valid date range of up to 31 days ending today or earlier.')
      return
    }
    setLoading(true)
    try {
      const [attendance, campusOptions] = await Promise.all([
        fetchAttendanceState({ role: user.role, route: '/reports', dateRange: { from, through } }),
        user.organizationId && user.schoolId
          ? fetchStudentCampusOptions({ organizationId: user.organizationId, schoolId: user.schoolId }).catch(() => [])
          : [],
      ])
      setResult(attendance)
      setCampuses(campusOptions)
      setCampusId('')
      setClassName('')
    } catch (loadError) {
      setError(getAttendanceErrorMessage(loadError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="dashboard-page">
      <div className="communication-filters"><button type="button" className="secondary-button" onClick={() => setReportType('attendance')}>Attendance reports</button><button type="button" className="secondary-button" onClick={() => void showExams()}>Exam reports</button></div>
      {reportType === 'exams' ? <><header className="panel-header"><h1>Exam Reports</h1><p className="student-muted">Published status, marks recorded, absences, and average score by assessment.</p></header>{error && <p role="alert">{error}</p>}<section className="panel-card"><button type="button" className="secondary-button" disabled={!exams.length} onClick={() => exportToCsv({ title: 'Exam Reports', filename: 'exam-reports', columns: ['Date', 'Assessment', 'Class', 'Section', 'Subject', 'Published', 'Marked', 'Absent', 'Average %'], rows: exams.map((exam) => [exam.date, exam.title, exam.className, exam.section, exam.subject, exam.published ? 'Yes' : 'No', exam.marked, exam.absent, exam.averagePercent ?? '']) })}>Download CSV</button>{loading ? <p>Loading exam results…</p> : exams.length ? <div className="table-card"><table><thead><tr><th>Date</th><th>Assessment</th><th>Class</th><th>Subject</th><th>Status</th><th>Marked</th><th>Absent</th><th>Average</th></tr></thead><tbody>{exams.map((exam) => <tr key={exam.id}><td>{exam.date}</td><td>{exam.title}</td><td>{exam.className}-{exam.section}</td><td>{exam.subject}</td><td>{exam.published ? 'Published' : 'Draft'}</td><td>{exam.marked}</td><td>{exam.absent}</td><td>{exam.averagePercent === null ? '—' : `${exam.averagePercent}%`}</td></tr>)}</tbody></table></div> : <p>No assessments recorded.</p>}</section></> : <>
      <header className="panel-header">
        <h1>Attendance Reports</h1>
        <p className="student-muted">Review and export recorded attendance by date and class.</p>
      </header>
      <form className="panel-card" onSubmit={generate}>
        <div className="communication-filters">
          <label>From <input type="date" value={from} max={today} required disabled={loading} onChange={(event) => { setFrom(event.target.value); setResult(null) }} /></label>
          <label>Through <input type="date" value={through} min={from} max={today} required disabled={loading} onChange={(event) => { setThrough(event.target.value); setResult(null) }} /></label>
          <button type="submit" className="primary-button" disabled={loading}>{loading ? 'Loading…' : 'Generate Report'}</button>
        </div>
        {error ? <p role="alert">{error}</p> : null}
      </form>
      {result ? (
        <div className="panel-card">
          <div className="panel-header flex-header">
            <label>Campus <select value={campusId} onChange={(event) => { setCampusId(event.target.value); setClassName('') }}>
              <option value="">All campuses</option>
              {campusIds.map((id) => <option key={id} value={id}>{campusLabel(id)}</option>)}
            </select></label>
            <label>Class <select value={className} onChange={(event) => setClassName(event.target.value)}>
              <option value="">All classes</option>
              {classes.map((name) => <option key={name}>{name}</option>)}
            </select></label>
            <button type="button" className="secondary-button" disabled={!rows.length} onClick={() => exportToCsv({
              title: 'Attendance Report', filename: `attendance-${from}-${through}`, columns, rows,
            })}>Download CSV</button>
          </div>
          {rows.length ? (
            <div className="table-card">
              <table>
                <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
                <tbody>{rows.map((row, index) => <tr key={sessions[index].id}>{row.map((cell, cellIndex) => <td key={columns[cellIndex]}>{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ) : <p role="status">No attendance sessions in this range.</p>}
        </div>
      ) : null}
      </>}
    </section>
  )
}

export default ReportsPage
