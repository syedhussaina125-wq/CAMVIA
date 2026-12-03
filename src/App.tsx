import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode, type SubmitEvent } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lightbulb,
  LockKeyhole,
  Mail,
  Menu,
  Moon,
  Sun,
  Banknote,
  Bell,
  BellRing,
  BookCheck,
  BookOpenText,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  CircleDollarSign,
  ClipboardCheck,
  CreditCard,
  Gauge,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  Wallet,
  X,
  Zap,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  type NavigateFunction,
} from 'react-router-dom'
import {
  type Role,
  type SchoolUser,
  type SessionUser,
} from './mockData'
import { AttendanceNavigationGuardContext, type AttendanceNavigationGuard } from './components/AttendanceNavigationGuard'
const PublicRegistrationPage = lazy(() => import('./RegistrationPages').then((module) => ({ default: module.PublicRegistrationPage })))
const NoticesPage = lazy(() => import('./NoticesPage'))
const ParentPortal = lazy(() => import('./ParentPortal'))
const StudentPortal = lazy(() => import('./StudentPortal'))
const HomeworkPage = lazy(() => import('./HomeworkPage'))
const StudentAccountBackfillPage = lazy(() => import('./StudentAccountBackfillPage'))
const TimetablePage = lazy(() => import('./TimetablePage'))
const SchoolSetupPage = lazy(() => import('./SchoolSetupPage'))
const SchoolCalendarPage = lazy(() => import('./SchoolCalendarPage'))
const AssessmentsPage = lazy(() => import('./AssessmentsPage'))
const TeacherAttendancePage = lazy(() => import('./TeacherAttendancePage'))
const TeacherIdCardPanel = lazy(() => import('./components/TeacherIdCardPanel').then((module) => ({ default: module.TeacherIdCardPanel })))
const StudentDetailPage = lazy(() => import('./StudentPages').then((module) => ({ default: module.StudentDetailPage })))
const StudentsPage = lazy(() => import('./StudentPages').then((module) => ({ default: module.StudentsPage })))
const AttendancePage = lazy(() => import('./AttendancePages').then((module) => ({ default: module.AttendancePage })))
const TakeAttendancePage = lazy(() => import('./AttendancePages').then((module) => ({ default: module.TakeAttendancePage })))
const FeeStudentDetailPage = lazy(() => import('./FeesPages').then((module) => ({ default: module.FeeStudentDetailPage })))
const FeesPage = lazy(() => import('./FeesPages').then((module) => ({ default: module.FeesPage })))
const CommunicationPage = lazy(() => import('./CommunicationPages').then((module) => ({ default: module.CommunicationPage })))
const TrashPage = lazy(() => import('./TrashPage').then((module) => ({ default: module.TrashPage })))
const AskEduPage = lazy(() => import('./AskEduPage').then((module) => ({ default: module.AskEduPage })))
const ReportsPage = lazy(() => import('./ReportsPage').then((module) => ({ default: module.ReportsPage })))
const AdministrationPage = lazy(() => import('./AdministrationPages').then((module) => ({ default: module.AdministrationPage })))
const ProfilesDirectoryPage = lazy(() => import('./AdministrationPages').then((module) => ({ default: module.ProfilesDirectoryPage })))
const TeachersDirectoryPage = lazy(() => import('./AdministrationPages').then((module) => ({ default: module.TeachersDirectoryPage })))
const StatementsPage = lazy(() => import('./StatementsPage').then((module) => ({ default: module.StatementsPage })))
import { type AlertItem } from './alertsData'
import {
  type NewStudent,
  type Student,
} from './studentData'
import {
  getAttendanceClasses,
  getAttendanceClassId,
  getAttendanceAttention,
  mergeAttendanceState,
  getGroupedAttendanceChartDataFromDailyCounts,
  getAttendanceTrend,
  getSessionForClass,
  type AttendanceClass,
  type AttendanceOverviewTimeframe,
  type AttendanceState,
  type AttendanceSubmission,
  type GroupedAttendanceSeries,
} from './attendanceData'
import { isSupabaseConfigured, supabase } from './lib/supabase'
import { formatMMSS, getActiveLockout, getActiveProfile, normalizeRole, resetPasswordForEmail, signInWithIdentifier, signOut as signOutSupabase, updateUserPassword, type AppProfile } from './services/auth'
import { createStudentRecord as createLiveStudent, fetchStudentRosterPage, fetchStudents, fetchTeacherAssignments, fetchSubjectAssignments, importStudentsBatch } from './services/students'
import { fetchProfiles } from './services/users'
import { deactivateSchoolUser, inviteSchoolUser, updateSchoolUser, type SchoolUserInput } from './services/userManagement'
import { fetchAttendanceState, getAttendanceErrorMessage, saveAttendance as saveLiveAttendance, correctAttendanceSession } from './services/attendance'
import { createFeeInvoice as createLiveFeeInvoice, fetchFeeState, recordFeePayment as recordLiveFeePayment } from './services/fees'
import { fetchCommunicationState, saveCommunicationDraft as saveLiveCommunicationDraft, transitionCommunication, deleteCommunicationDraft } from './services/communication'
import { fetchLiveAlerts } from './services/alerts'
import {
  fetchDashboardAttendanceSummary,
  fetchDashboardStudentSummary,
  type DashboardAttendanceSummary,
  type DashboardStudentSummary,
} from './services/dashboard'
import { formatRpcErrorMessage } from './utils/errorMapping'
import { effectiveSchoolTimezone, formatInSchoolTimezone, schoolDateKey, schoolMonthKey } from './utils/schoolTimezone'
import { compareClassNames, compareNaturalText } from './utils/sortOrder'
import {
  fetchAdministrationSnapshot,
  saveCampusSettings,
  saveSchoolSettings,
  type AdministrationSnapshot,
  type CampusSettingsRecord,
  type SchoolSettingsRecord,
} from './services/administration'
import {
  getFeeCollectionTrend,
  getFeeInvoices,
  getFeeMetrics,
  getFeePaymentsCollected,
  mergeFeeState,
  type FeeInvoiceCreationInput,
  type FeePaymentSubmission,
  type FeeState,
} from './feeData'
import {
  getAccessibleCommunication,
  getCommunicationSummary,
  type CommunicationDraftSubmission,
  type CommunicationMessageView,
  type CommunicationOperation,
  type CommunicationState,
} from './communicationData'
const AIBuddy = lazy(() => import('./components/ai-buddy/AIBuddy').then((module) => ({ default: module.AIBuddy })))
import { AskCamviaProvider } from './components/ai-buddy/AskCamviaContext'
import { dispatchBuddyEvent } from './components/ai-buddy/events'
import camviaLogo from './assets/camvia-dark-logo.png'
import camviaLightLogo from './assets/camvia-light-logo.png'
import schoolBuildingIllustration from './assets/school-building-reference.png'
import './App.css'
import './LoginPage.css'

function useLoginTheme() {
  const [loginTheme, setLoginTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light'
    try {
      return window.localStorage.getItem('camvia_login_theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })

  const toggleLoginTheme = () => {
    const nextTheme = loginTheme === 'light' ? 'dark' : 'light'
    setLoginTheme(nextTheme)
    try {
      window.localStorage.setItem('camvia_login_theme', nextTheme)
    } catch {
      // Theme switching still works when browser storage is unavailable.
    }
  }

  return { loginTheme, toggleLoginTheme }
}

const emptyAttendanceState: AttendanceState = { sessions: [], records: [] }
const emptyCommunicationState: CommunicationState = { messages: [] }

type ToastState = {
  type: 'success' | 'error' | 'info'
  text: string
}

type NavItem = {
  label: string
  path: string
  icon: LucideIcon
}

type StatItem = {
  label: string
  value: string
  subLabel: string
  trendLabel?: string
  tone: 'blue' | 'cyan' | 'purple' | 'amber' | 'green' | 'red'
  icon: LucideIcon
}

type AttentionItem = {
  level: 'HIGH' | 'MEDIUM' | 'NOTICE'
  title: string
  detail: string
  cta: string
  path?: string
}

type QuickAction = {
  label: string
  description: string
  icon: LucideIcon
  path: string
}

type TrendPoint = {
  day: string
  value: number
  date?: string
  total?: number
}

type DashboardConfig = {
  stats: StatItem[]
  morningBrief?: {
    summary: string
    cta: string
  }
  attention: AttentionItem[]
  quickActions: QuickAction[]
  trend: TrendPoint[]
}

const walkthroughStorageKey = 'walkthroughCompletedByRole'
const legacyFeesStorageKey = 'edupulse_fees'

const defaultWalkthroughState: Record<Role, boolean> = {
  admin: false,
  principal: false,
  finance: false,
  teacher: false,
}

const walkthroughStepsByRole: Record<Role, Array<{ title: string; text: string }>> = {
  admin: [
    { title: 'Your dashboard', text: 'This is your dashboard. See what needs attention today.' },
    { title: 'Students', text: 'Students gives you quick access to every Student 360 record in your school.' },
    { title: 'Attendance', text: 'Attendance lets you review daily class status and follow up on risks.' },
    { title: 'Alerts', text: 'Alerts highlights the items that need follow-up today.' },
    { title: 'Ask CAMVIA', text: 'Ask CAMVIA lets you ask questions about your authorized school data.' },
  ],
  principal: [
    { title: 'School overview', text: 'This is your dashboard. See trends and attention areas at a glance.' },
    { title: 'Students', text: 'Use Student 360 to review student-level detail and context quickly.' },
    { title: 'Attendance', text: 'Attendance helps you monitor class health and follow-up priorities.' },
    { title: 'Alerts', text: 'Alerts surfaces the issues that need your review and action.' },
    { title: 'Ask CAMVIA', text: 'Ask CAMVIA gives you fast, role-aware answers from the school data you can access.' },
  ],
  finance: [
    { title: 'Finance dashboard', text: 'This dashboard brings fee collections, balances, and overdue attention into one place.' },
    { title: 'Fees & Collections', text: 'Fees & Collections shows outstanding and overdue balances across the school.' },
    { title: 'Parent Communication', text: 'Use Parent Communication to prepare reminders and follow-ups.' },
    { title: 'Ask CAMVIA', text: 'Ask CAMVIA helps you answer fee and collection questions using your authorized data.' },
  ],
  teacher: [
    { title: 'Your dashboard', text: 'This is your teacher dashboard. Focus on your classes and student needs.' },
    { title: 'My Classes', text: 'My Classes shows the students and sections assigned to you.' },
    { title: 'Attendance', text: 'Attendance lets you mark attendance and review class participation.' },
    { title: 'Alerts', text: 'Alerts surfaces the attendance and student follow-ups that need your attention.' },
    { title: 'Parent Communication', text: 'Use Parent Communication to prepare a quick update or reminder.' },
  ],
}

const roleLabels: Record<Role, string> = {
  admin: 'Admin / School Owner',
  principal: 'Principal',
  finance: 'Finance Manager',
  teacher: 'Teacher',
}

type GlobalSearchResult = {
  id: string
  title: string
  subtitle: string
  category: 'Student' | 'Staff' | 'Page'
  path: string
}

const routeTitles: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/finance/dashboard': 'Finance Dashboard',
  '/teacher/dashboard': 'Teacher Dashboard',
  '/students': 'Students',
  '/student-accounts': 'Student Accounts',
  '/timetable': 'Timetable',
  '/attendance': 'Attendance',
  '/statements/attendance': 'Attendance Statement',
  '/fees': 'Fees & Collections',
  '/statements/account': 'Account Statement',
  '/alerts': 'Alerts',
  '/approvals': 'Approval Center',
  '/communication': 'Parent Communication',
  '/notices': 'Announcements & complaints',
  '/ask-edu': 'Ask CAMVIA',
  '/administration': 'Administration',
  '/school-setup': 'School Setup',
  '/school-calendar': 'School Calendar',
  '/reports': 'Reports',
  '/users': 'Users',
  '/teachers': 'Teachers',
  '/homework': 'Homework',
  '/assessments': 'Exams & Gradebook',
  '/staff-attendance': 'Teacher Attendance',
  '/my-id-card': 'My ID Card',
  '/my-classes': 'My Classes',
  '/trash': 'Trash',
}

const buddyEnabled = import.meta.env.VITE_ENABLE_CAMVIA_BUDDY === 'true'
const navByRole: Record<Role, NavItem[]> = {
  admin: [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { label: 'Students', path: '/students', icon: GraduationCap },
    { label: 'Student Accounts', path: '/student-accounts', icon: KeyRound },
    { label: 'Timetable Maker', path: '/timetable', icon: CalendarDays },
    { label: 'Attendance', path: '/attendance', icon: ClipboardCheck },
    { label: 'Teacher Attendance', path: '/staff-attendance', icon: CreditCard },
    { label: 'Fees & Collections', path: '/fees', icon: Wallet },
    { label: 'Alerts', path: '/alerts', icon: BellRing },
    { label: 'Approval Center', path: '/approvals', icon: ShieldCheck },
    { label: 'Announcements & complaints', path: '/notices', icon: MessageSquareText },
    { label: 'Parent Communication', path: '/communication', icon: MessageSquareText },
    ...(buddyEnabled ? [{ label: 'Ask CAMVIA (Beta)', path: '/ask-edu', icon: Sparkles }] : []),
    { label: 'Reports', path: '/reports', icon: Gauge },
    { label: 'School Setup', path: '/school-setup', icon: Building2 },
    { label: 'School Calendar', path: '/school-calendar', icon: CalendarDays },
    { label: 'Administration', path: '/administration', icon: UserCog },
    { label: 'Users', path: '/users', icon: Users },
    { label: 'Teachers', path: '/teachers', icon: BookOpenText },
    { label: 'Homework', path: '/homework', icon: BookOpenText },
    { label: 'Exams & Gradebook', path: '/assessments', icon: BookOpenText },
    { label: 'Trash', path: '/trash', icon: Trash2 },
  ],
  principal: [
    { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { label: 'Students', path: '/students', icon: GraduationCap },
    { label: 'Student Accounts', path: '/student-accounts', icon: KeyRound },
    { label: 'Timetable', path: '/timetable', icon: CalendarDays },
    { label: 'Attendance', path: '/attendance', icon: ClipboardCheck },
    { label: 'Teacher Attendance', path: '/staff-attendance', icon: CreditCard },
    { label: 'Alerts', path: '/alerts', icon: BellRing },
    { label: 'Approval Center', path: '/approvals', icon: ShieldCheck },
    { label: 'Announcements & complaints', path: '/notices', icon: MessageSquareText },
    { label: 'Parent Communication', path: '/communication', icon: MessageSquareText },
    ...(buddyEnabled ? [{ label: 'Ask CAMVIA (Beta)', path: '/ask-edu', icon: Sparkles }] : []),
    { label: 'Reports', path: '/reports', icon: Gauge },
    { label: 'Homework', path: '/homework', icon: BookOpenText },
    { label: 'Exams & Gradebook', path: '/assessments', icon: BookOpenText },
  ],
  finance: [
    { label: 'Dashboard', path: '/finance/dashboard', icon: LayoutDashboard },
    { label: 'Students', path: '/students', icon: GraduationCap },
    { label: 'Fees & Collections', path: '/fees', icon: Wallet },
    { label: 'Alerts', path: '/alerts', icon: BellRing },
    { label: 'Parent Communication', path: '/communication', icon: MessageSquareText },
    ...(buddyEnabled ? [{ label: 'Ask CAMVIA (Beta)', path: '/ask-edu', icon: Sparkles }] : []),
  ],
  teacher: [
    { label: 'Dashboard', path: '/teacher/dashboard', icon: LayoutDashboard },
    { label: 'My Classes', path: '/my-classes', icon: BookOpenText },
    { label: 'Timetable', path: '/timetable', icon: CalendarDays },
    { label: 'My ID Card', path: '/my-id-card', icon: CreditCard },
    { label: 'Homework', path: '/homework', icon: BookOpenText },
    { label: 'Exams & Gradebook', path: '/assessments', icon: BookOpenText },
    { label: 'Students', path: '/students', icon: GraduationCap },
    { label: 'Attendance', path: '/attendance', icon: ClipboardCheck },
    { label: 'Announcements & complaints', path: '/notices', icon: MessageSquareText },
    { label: 'Parent Communication', path: '/communication', icon: MessageSquareText },
    { label: 'Alerts', path: '/alerts', icon: BellRing },
  ],
}

const allowedRoutes: Record<Role, string[]> = {
  admin: ['/dashboard', '/students', '/student-accounts', '/timetable', '/attendance', '/staff-attendance', '/statements/attendance', '/fees', '/statements/account', '/alerts', '/approvals', '/communication', '/notices', '/ask-edu', '/school-setup', '/school-calendar', '/administration', '/reports', '/users', '/teachers', '/homework', '/assessments', '/trash'],
  principal: ['/dashboard', '/students', '/student-accounts', '/timetable', '/attendance', '/staff-attendance', '/statements/attendance', '/statements/account', '/alerts', '/approvals', '/communication', '/notices', '/ask-edu', '/reports', '/homework', '/assessments'],
  finance: ['/finance/dashboard', '/students', '/fees', '/statements/account', '/alerts', '/communication', '/ask-edu'],
  teacher: ['/teacher/dashboard', '/my-classes', '/timetable', '/my-id-card', '/students', '/attendance', '/statements/attendance', '/communication', '/notices', '/alerts', '/homework', '/assessments'],
}

const dashboardFixtures: Record<Role, DashboardConfig> = {
  admin: {
    stats: [
      { label: 'Students', value: '0', subLabel: 'Total students', tone: 'blue', icon: Users },
      { label: 'Attendance', value: '0%', subLabel: 'Today', tone: 'cyan', icon: ClipboardCheck },
      { label: 'Collected This Month', value: 'PKR 0', subLabel: 'Fee collections', tone: 'green', icon: Wallet },
      { label: 'Outstanding', value: 'PKR 0', subLabel: 'Current fee balance', tone: 'purple', icon: CreditCard },
      { label: 'Overdue', value: 'PKR 0', subLabel: 'Past-due balance', tone: 'red', icon: AlertTriangle },
      { label: 'Parent Communications Awaiting Approval', value: '0', subLabel: 'Pending review', tone: 'amber', icon: MessageSquareText },
      { label: 'Alerts', value: '0', subLabel: 'Need attention', tone: 'amber', icon: BellRing },
    ],
    morningBrief: {
      summary: 'Attendance and school metrics will appear once student and class data is added.',
      cta: 'Add Students',
    },
    attention: [],
    quickActions: [
      { label: 'Add Student', description: 'Create a student record for this school', icon: GraduationCap, path: '/students' },
      { label: 'Add User', description: 'Invite a staff or teacher account', icon: UserCog, path: '/users' },
      { label: 'Mark Attendance', description: 'Open today’s class attendance workflow', icon: ClipboardCheck, path: '/attendance' },
      { label: 'View Alerts', description: 'Review active school follow-ups', icon: BellRing, path: '/alerts' },
    ],
    trend: [],
  },
  principal: {
    stats: [
      { label: 'Students', value: '0', subLabel: 'Total students', tone: 'blue', icon: Users },
      { label: 'Attendance', value: '0%', subLabel: 'Today', tone: 'blue', icon: ClipboardCheck },
      { label: 'Present', value: '0', subLabel: 'Students present', tone: 'green', icon: Users },
      { label: 'Absent', value: '0', subLabel: 'Students absent', tone: 'amber', icon: AlertTriangle },
      { label: 'Attendance Alerts', value: '0', subLabel: 'Based on recorded sessions', tone: 'red', icon: BellRing },
      { label: 'Collected This Month', value: 'PKR 0', subLabel: 'Fee collections', tone: 'green', icon: Wallet },
      { label: 'Outstanding', value: 'PKR 0', subLabel: 'Current fee balance', tone: 'purple', icon: CreditCard },
      { label: 'Overdue', value: 'PKR 0', subLabel: 'Past-due balance', tone: 'amber', icon: AlertTriangle },
      { label: 'Parent Communications Awaiting Approval', value: '0', subLabel: 'Pending review', tone: 'purple', icon: MessageSquareText },
    ],
    morningBrief: {
      summary: 'Attendance and school metrics will appear once student and class data is added.',
      cta: 'View Students',
    },
    attention: [],
    quickActions: [
      { label: 'View Attendance', description: 'Review daily attendance performance and risks', icon: ClipboardCheck, path: '/attendance' },
      { label: 'View Students', description: 'Open student records and academic summaries', icon: GraduationCap, path: '/students' },
      { label: 'Review Approvals', description: 'Approve submitted parent communications', icon: ShieldCheck, path: '/approvals' },
      { label: 'Review Alerts', description: 'Check the latest school and campus alerts', icon: BellRing, path: '/alerts' },
    ],
    trend: [],
  },
  finance: {
    stats: [
      { label: 'Expected', value: 'PKR 0', subLabel: 'Total expected fees', tone: 'blue', icon: Banknote },
      { label: 'Collected', value: 'PKR 0', subLabel: 'This month', tone: 'green', icon: CircleDollarSign },
      { label: 'Outstanding', value: 'PKR 0', subLabel: 'Current balance', tone: 'purple', icon: CreditCard },
      { label: 'Overdue', value: 'PKR 0', subLabel: 'Past due amount', tone: 'red', icon: AlertTriangle },
      { label: 'Fee Reminders Awaiting Review', value: '0', subLabel: 'Pending approval', tone: 'amber', icon: MessageSquareText },
    ],
    morningBrief: {
      summary: 'Fee collection totals will appear once student fee invoices are recorded.',
      cta: 'View Fees',
    },
    attention: [],
    quickActions: [
      { label: 'View Outstanding Fees', description: 'Review unpaid balances and collection priorities', icon: Wallet, path: '/fees' },
      { label: 'Prepare Fee Reminder', description: 'Draft and send parent payment follow-ups', icon: MessageSquareText, path: '/communication' },
      { label: 'View Collections', description: 'Track this month’s cash collections and trends', icon: TrendingUp, path: '/fees' },
    ],
    trend: [],
  },
  teacher: {
    stats: [
      { label: 'My Classes', value: '0', subLabel: 'Assigned classes', tone: 'blue', icon: BookCheck },
      { label: 'Students', value: '0', subLabel: 'Assigned students', tone: 'cyan', icon: Users },
      { label: 'Attendance', value: '0%', subLabel: "Today's attendance", tone: 'green', icon: ClipboardCheck },
      { label: 'Attendance Alerts', value: '0', subLabel: 'Based on recorded sessions', tone: 'amber', icon: AlertTriangle },
      { label: 'Draft Attendance Messages', value: '0', subLabel: 'Ready to submit', tone: 'purple', icon: MessageSquareText },
    ],
    morningBrief: {
      summary: 'Attendance summary will appear once classroom sessions are recorded.',
      cta: 'View Attendance',
    },
    attention: [],
    quickActions: [
      { label: 'Take Attendance', description: 'Mark class attendance and review classroom status', icon: ClipboardCheck, path: '/attendance' },
      { label: 'View My Students', description: 'Open classroom records for assigned learners', icon: GraduationCap, path: '/students' },
      { label: 'Review Alerts', description: 'Check attendance and student follow-up notifications', icon: BellRing, path: '/alerts' },
    ],
    trend: [],
  },
}

function readLocalStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') {
    return fallback
  }

  try {
    const saved = window.localStorage.getItem(key)
    return saved ? (JSON.parse(saved) as T) : fallback
  } catch {
    return fallback
  }
}

function defaultDashboardForRole(role: Role) {
  if (role === 'finance') {
    return '/finance/dashboard'
  }

  if (role === 'teacher') {
    return '/teacher/dashboard'
  }

  return '/dashboard'
}

type AttendanceRouteProps = Readonly<{
  user: SessionUser
  students: Student[]
  attendance: AttendanceState
  loading: boolean
  error: string
  onRetry: () => void
  onRefresh?: () => void
  onCorrectAttendance?: (payload: {
    sessionId: string
    records: Array<{ student_id: string; status: 'PRESENT' | 'ABSENT' | 'LATE'; note?: string }>
    reason: string
  }) => Promise<void>
}>

function AttendanceRoute({ user, students, attendance, loading, error, onRetry, onRefresh, onCorrectAttendance }: AttendanceRouteProps) {
  const navigate = useNavigate()
  return (
    <AttendancePage
      user={user}
      students={students}
      attendance={attendance}
      loading={loading}
      error={error}
      onRetry={onRetry}
      onRefresh={onRefresh}
      onCorrectAttendance={onCorrectAttendance}
      onPrepareMessage={(studentId) => navigate(
        `/communication?studentId=${encodeURIComponent(studentId)}&sourceType=ATTENDANCE&sourceId=${encodeURIComponent(studentId)}`,
      )}
    />
  )
}

async function buildSessionUser(profile: AppProfile): Promise<SessionUser> {
  const role = normalizeRole(profile.role)
  let teacherAssignments: SessionUser['teacherAssignments'] = []
  let subjectAssignments: NonNullable<SessionUser['subjectAssignments']> = []
  if (role === 'teacher') {
    ;[teacherAssignments, subjectAssignments] = await Promise.all([fetchTeacherAssignments(), fetchSubjectAssignments()])
  }
  return {
    id: profile.id.split('').reduce((value, char) => (value * 31 + (char.codePointAt(0) ?? 0)) >>> 0, 0),
    authUserId: profile.id,
    organizationId: profile.organization_id,
    schoolId: profile.school_id,
    campusId: profile.campus_id,
    schoolTimezone: profile.school_timezone,
    name: profile.full_name,
    email: profile.email,
    role,
    schoolName: profile.school_name ?? 'No school assigned',
    campusName: profile.campus_name ?? 'No campus assigned',
    teacherAssignments,
    subjectAssignments,
  }
}

function logStartupTiming(
  stage: string,
  startedAt: number,
  details: Record<string, string | number | null> = {},
): void {
  if (!import.meta.env.DEV) return
  console.info('[CAMVIA Startup]', {
    stage,
    durationMs: Math.round(performance.now() - startedAt),
    ...details,
  })
}

function isPasswordSetupPath(): boolean {
  if (typeof window === 'undefined') return false
  const p = window.location.pathname
  const h = window.location.hash
  return (
    p.startsWith('/set-password') ||
    p.startsWith('/reset-password') ||
    p.startsWith('/auth/callback') ||
    h.includes('type=invite') ||
    h.includes('type=recovery')
  )
}

type UserDataLoaders = Readonly<{
  userRole: Role
  resolutionId: number
  currentResolutionId: () => number
  loadedStudents: Promise<Student[]>
  setFees: React.Dispatch<React.SetStateAction<FeeState>>
  setFeesError: React.Dispatch<React.SetStateAction<string>>
  setFeesLoading: React.Dispatch<React.SetStateAction<boolean>>
  setCommunication: React.Dispatch<React.SetStateAction<CommunicationState>>
  setCommunicationError: React.Dispatch<React.SetStateAction<string>>
  setCommunicationLoading: React.Dispatch<React.SetStateAction<boolean>>
  refreshAlerts: (ownerId: string, silent?: boolean) => Promise<void>
  refreshProfiles: (user: SessionUser, silent?: boolean) => Promise<void>
  refreshAdministration: (user: SessionUser, silent?: boolean) => Promise<void>
  profileId: string
  nextSession: SessionUser
}>

function createUserDataTasks(loaders: UserDataLoaders): Promise<unknown>[] {
  const {
    userRole,
    resolutionId,
    currentResolutionId,
    loadedStudents,
    setFees,
    setFeesError,
    setFeesLoading,
    setCommunication,
    setCommunicationError,
    setCommunicationLoading,
    refreshAlerts,
    refreshProfiles,
    refreshAdministration,
    profileId,
    nextSession,
  } = loaders

  const needsFees = userRole === 'admin' || userRole === 'principal' || userRole === 'finance'
  const needsProfiles = userRole === 'admin' || userRole === 'principal'
  const needsAdmin = userRole === 'admin'

  const parallelTasks: Promise<unknown>[] = []

  if (needsFees) {
    parallelTasks.push(
      fetchFeeState(loadedStudents)
        .then((nextFees) => {
          if (resolutionId === currentResolutionId()) setFees(nextFees)
        })
        .catch((error) => {
          console.error('[Supabase] Fee request failed:', error)
          if (resolutionId === currentResolutionId()) {
            setFeesError('Fee information could not be loaded from Supabase. Please retry.')
          }
        })
        .finally(() => {
          if (resolutionId === currentResolutionId()) setFeesLoading(false)
        })
    )
  }

  parallelTasks.push(
    fetchCommunicationState(loadedStudents)
      .then((nextCommunication) => {
        if (resolutionId === currentResolutionId()) {
          window.localStorage.removeItem('edupulse_communication')
          setCommunication(nextCommunication)
        }
      })
      .catch((error) => {
        console.error('[Supabase] Communication request failed:', error)
        if (resolutionId === currentResolutionId()) {
          setCommunicationError('Parent communication could not be loaded from Supabase. Please retry.')
          setCommunication(emptyCommunicationState)
        }
      })
      .finally(() => {
        if (resolutionId === currentResolutionId()) setCommunicationLoading(false)
      })
  )

  parallelTasks.push(refreshAlerts(profileId))
  if (needsProfiles) parallelTasks.push(refreshProfiles(nextSession))
  if (needsAdmin) parallelTasks.push(refreshAdministration(nextSession))

  return parallelTasks
}

type SignedOutStateSetters = Readonly<{
  setSession: React.Dispatch<React.SetStateAction<SessionUser | null>>
  setStudents: React.Dispatch<React.SetStateAction<Student[]>>
  setAttendance: React.Dispatch<React.SetStateAction<AttendanceState>>
  setFees: React.Dispatch<React.SetStateAction<FeeState>>
  setCommunication: React.Dispatch<React.SetStateAction<CommunicationState>>
  setLiveProfiles: React.Dispatch<React.SetStateAction<SchoolUser[]>>
  setAuthLoading: React.Dispatch<React.SetStateAction<boolean>>
  setStudentsLoading: React.Dispatch<React.SetStateAction<boolean>>
  setAttendanceLoading: React.Dispatch<React.SetStateAction<boolean>>
  setFeesLoading: React.Dispatch<React.SetStateAction<boolean>>
  setCommunicationLoading: React.Dispatch<React.SetStateAction<boolean>>
  setProfilesLoading: React.Dispatch<React.SetStateAction<boolean>>
}>

function resetAppStateToSignedOut(setters: SignedOutStateSetters) {
  setters.setSession(null)
  setters.setStudents([])
  setters.setAttendance(emptyAttendanceState)
  setters.setFees({ invoices: [], payments: [] })
  setters.setCommunication(emptyCommunicationState)
  setters.setLiveProfiles([])
  setters.setAuthLoading(false)
  setters.setStudentsLoading(false)
  setters.setAttendanceLoading(false)
  setters.setFeesLoading(false)
  setters.setCommunicationLoading(false)
  setters.setProfilesLoading(false)
}

function useAppSessionManager() {
  const [session, setSession] = useState<SessionUser | null>(null)
  const [parentMode, setParentMode] = useState(() => window.sessionStorage.getItem('camvia-parent-mode') === 'true')
  const [studentUserId, setStudentUserId] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured)
  const [authError, setAuthError] = useState(isSupabaseConfigured ? '' : 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  const [students, setStudents] = useState<Student[]>([])
  const [studentsLoading, setStudentsLoading] = useState(isSupabaseConfigured)
  const [studentsError, setStudentsError] = useState('')
  const [liveProfiles, setLiveProfiles] = useState<SchoolUser[]>([])
  const [profilesLoading, setProfilesLoading] = useState(isSupabaseConfigured)
  const [profilesError, setProfilesError] = useState('')
  const [attendance, setAttendance] = useState<AttendanceState>(emptyAttendanceState)
  const [attendanceLoading, setAttendanceLoading] = useState(isSupabaseConfigured)
  const [attendanceError, setAttendanceError] = useState('')
  const [fees, setFees] = useState<FeeState>({ invoices: [], payments: [] })
  const [feesLoading, setFeesLoading] = useState(isSupabaseConfigured)
  const [feesError, setFeesError] = useState('')
  const [communication, setCommunication] = useState<CommunicationState>(emptyCommunicationState)
  const [communicationLoading, setCommunicationLoading] = useState(true)
  const [communicationError, setCommunicationError] = useState('')
  const [alertSnapshot, setAlertSnapshot] = useState<{ ownerId: string | null; items: AlertItem[] }>({ ownerId: null, items: [] })
  const [alertsLoading, setAlertsLoading] = useState(true)
  const [alertsError, setAlertsError] = useState('')
  const [administration, setAdministration] = useState<AdministrationSnapshot | null>(null)
  const [administrationLoading, setAdministrationLoading] = useState(true)
  const [administrationError, setAdministrationError] = useState('')

  const authResolutionId = useRef(0)
  const studentsRequestId = useRef(0)
  const resolvingUserId = useRef<string | null>(null)
  const resolvedUserId = useRef<string | null>(null)

  const refreshAlerts = async (ownerId: string, silent = false) => {
    if (!silent) setAlertsLoading(true)
    setAlertsError('')
    try {
      const nextAlerts = await fetchLiveAlerts()
      if (resolvedUserId.current === ownerId) {
        setAlertSnapshot({ ownerId, items: nextAlerts })
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load alerts from Supabase.'
      console.error('[Supabase] Live alerts request failed:', message)
      if (resolvedUserId.current === ownerId) {
        setAlertSnapshot({ ownerId, items: [] })
        setAlertsError('Alerts could not be loaded from Supabase. Please retry.')
      }
    } finally {
      if (!silent && resolvedUserId.current === ownerId) setAlertsLoading(false)
    }
  }

  const refreshAdministration = async (owner: SessionUser, silent = false) => {
    if (owner.role !== 'admin' || !owner.organizationId || !owner.schoolId) {
      setAdministration(null)
      setAdministrationLoading(false)
      setAdministrationError('')
      return
    }

    if (!silent) setAdministrationLoading(true)
    setAdministrationError('')
    try {
      const nextSnapshot = await fetchAdministrationSnapshot(owner.organizationId, owner.schoolId)
      if (resolvedUserId.current === owner.authUserId) {
        setAdministration(nextSnapshot)
        window.localStorage.removeItem('edupulse_settings_v1')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load school administration settings.'
      console.error('[Supabase] Administration settings request failed:', message)
      if (resolvedUserId.current === owner.authUserId) {
        setAdministration(null)
        setAdministrationError('School settings could not be loaded from Supabase. Please retry.')
      }
    } finally {
      if (!silent && resolvedUserId.current === owner.authUserId) setAdministrationLoading(false)
    }
  }

  const refreshStudents = async (owner: SessionUser, silent = false): Promise<Student[] | null> => {
    const requestId = ++studentsRequestId.current
    if (!silent) setStudentsLoading(true)
    setStudentsError('')
    try {
      const nextStudents = await fetchStudents({
        organizationId: owner.organizationId,
        schoolId: owner.schoolId,
      })
      if (requestId === studentsRequestId.current && resolvedUserId.current === owner.authUserId) {
        setStudents(nextStudents)
        return nextStudents
      }
      return null
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load students from Supabase.'
      console.error('[Supabase] Student directory retry failed:', message)
      if (requestId === studentsRequestId.current) {
        setStudentsError('Students could not be loaded from Supabase. Please retry.')
      }
      return null
    } finally {
      if (requestId === studentsRequestId.current) setStudentsLoading(false)
    }
  }

  const refreshProfiles = async (owner: SessionUser, silent = false) => {
    if (owner.role !== 'admin' && owner.role !== 'principal') {
      setLiveProfiles([])
      setProfilesLoading(false)
      setProfilesError('')
      return
    }

    if (!silent) setProfilesLoading(true)
    setProfilesError('')
    try {
      const nextProfiles = await fetchProfiles()
      if (resolvedUserId.current === owner.authUserId) {
        setLiveProfiles(nextProfiles)
        window.localStorage.removeItem('edupulse_users')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load profiles from Supabase.'
      console.error('[Supabase] Profiles request failed:', message)
      if (resolvedUserId.current === owner.authUserId) {
        setProfilesError('Profiles could not be loaded from Supabase. Please retry.')
      }
    } finally {
      if (!silent && resolvedUserId.current === owner.authUserId) setProfilesLoading(false)
    }
  }





  const handleInactiveProfile = async () => {
    setSession(null)
    setAlertSnapshot({ ownerId: null, items: [] })
    setAlertsLoading(false)
    setAlertsError('')
    setStudents([])
    setAttendance(emptyAttendanceState)
    setFees({ invoices: [], payments: [] })
    setCommunication(emptyCommunicationState)
    setLiveProfiles([])
    setAdministration(null)
    setAdministrationLoading(false)
    setAdministrationError('')
    setAuthError('This account is inactive. Please contact the administrator.')
    setAuthLoading(false)
    setStudentsLoading(false)
    setAttendanceLoading(false)
    setFeesLoading(false)
    setCommunicationLoading(false)
    setProfilesLoading(false)
    await signOutSupabase()
  }

  const activateUser = async (profile: AppProfile, resolutionId: number) => {
    if (profile.status !== 'ACTIVE') {
      if (resolutionId !== authResolutionId.current) return null
      await handleInactiveProfile()
      return null
    }

    const sessionContextStartedAt = performance.now()
    const nextSession = await buildSessionUser(profile)
    logStartupTiming('session-context', sessionContextStartedAt, { role: nextSession.role })
    if (resolutionId !== authResolutionId.current) return null
    setAlertSnapshot({ ownerId: profile.id, items: [] })
    setSession(nextSession)
    setAdministration(null)
    resolvedUserId.current = profile.id
    setAuthError('')
    setAuthLoading(false)

    const userRole = nextSession.role
    const needsAttendance = userRole === 'admin' || userRole === 'principal' || userRole === 'teacher'
    const needsFees = userRole === 'admin' || userRole === 'principal' || userRole === 'finance'
    const needsComms = true
    const needsProfiles = userRole === 'admin' || userRole === 'principal'
    const needsAdmin = userRole === 'admin'

    setAdministrationLoading(needsAdmin)
    setAdministrationError('')
    setProfilesLoading(needsProfiles)
    setProfilesError('')
    setAlertsLoading(true)
    setAlertsError('')
    setStudentsLoading(true)
    setStudentsError('')
    setAttendanceLoading(needsAttendance)
    setAttendanceError('')
    setFeesLoading(needsFees)
    setFeesError('')
    setCommunicationLoading(needsComms)
    setCommunicationError('')

    let studentLoadFailed = false
    const attendanceTask = needsAttendance
      ? fetchAttendanceState({ role: userRole, route: window.location.pathname })
        .then((nextAttendance) => {
          if (resolutionId === authResolutionId.current) {
            setAttendance(nextAttendance)
            if (studentLoadFailed) {
              setAttendanceError('The student roster could not be loaded, so attendance classes are unavailable.')
            }
          }
        })
        .catch((error) => {
          if (resolutionId === authResolutionId.current) {
            setAttendanceError(getAttendanceErrorMessage(error))
          }
        })
        .finally(() => {
          if (resolutionId === authResolutionId.current) setAttendanceLoading(false)
        })
      : Promise.resolve()

    const rosterStartedAt = performance.now()
    const loadedStudents = refreshStudents(nextSession).then((rows) => {
      logStartupTiming('student-roster', rosterStartedAt, {
        count: rows?.length ?? null,
        outcome: rows ? 'loaded' : 'failed',
      })
      studentLoadFailed = rows === null
      if (rows === null) {
        if (needsAttendance && resolutionId === authResolutionId.current) {
          setAttendanceError('The student roster could not be loaded, so attendance classes are unavailable.')
        }
        throw new Error('Student scope could not be loaded for dependent records.')
      }
      return rows
    })
    const initialDataStartedAt = performance.now()
    const parallelTasks = createUserDataTasks({
      userRole,
      resolutionId,
      currentResolutionId: () => authResolutionId.current,
      loadedStudents,
      setFees,
      setFeesError,
      setFeesLoading,
      setCommunication,
      setCommunicationError,
      setCommunicationLoading,
      refreshAlerts,
      refreshProfiles,
      refreshAdministration,
      profileId: profile.id,
      nextSession,
    })

    const startupTasks = needsAttendance ? [...parallelTasks, attendanceTask] : parallelTasks
    await Promise.allSettled(startupTasks)
    logStartupTiming('initial-data', initialDataStartedAt, {
      role: nextSession.role,
      taskCount: startupTasks.length,
    })
    return nextSession
  }

  useEffect(() => {
    let alive = true
    const client = supabase
    if (!isSupabaseConfigured || !client) {
      return
    }



    const resolveUser = async (userId: string, isStudent: boolean) => {
      if (isPasswordSetupPath()) {
        setAuthLoading(false)
        return
      }
      if (resolvedUserId.current === userId || resolvingUserId.current === userId) return
      const resolutionId = ++authResolutionId.current
      studentsRequestId.current += 1
      resolvingUserId.current = userId
      setSession(null)
      setStudentUserId(null)
      if (isStudent) {
        const { data: activeStudent, error: studentError } = await (client as any).rpc('get_my_student_account')
        if (!alive || resolutionId !== authResolutionId.current) return
        if (studentError || !activeStudent) {
          setAuthError('This student account is inactive. Contact the school office.')
          setAuthLoading(false)
          resolvingUserId.current = null
          await signOutSupabase()
          return
        }
        setStudentUserId(userId)
        resolvedUserId.current = userId
        resolvingUserId.current = null
        setAuthError('')
        setAuthLoading(false)
        return
      }
      setAdministration(null)
      setAdministrationLoading(true)
      setAdministrationError('')
      setAdministrationLoading(false)
      setAdministrationError('')
      setStudents([])
      setAttendance(emptyAttendanceState)
      setFees({ invoices: [], payments: [] })
      setCommunication(emptyCommunicationState)
      setLiveProfiles([])
      setAuthLoading(true)
      setStudentsLoading(true)
      setAttendanceLoading(true)
      setFeesLoading(true)
      setCommunicationLoading(true)
      setCommunicationError('')
      setFeesError('')
      setProfilesLoading(true)
      try {
        const profileStartedAt = performance.now()
        const profile = await getActiveProfile(userId)
        logStartupTiming('profile', profileStartedAt, {
          outcome: profile ? 'loaded' : 'not-found',
          role: profile?.role ?? null,
        })
        if (!alive || resolutionId !== authResolutionId.current) return
        if (!profile) {
          setAuthError('This account is not configured for CAMVIA access.')
          setAuthLoading(false)
          setStudentsLoading(false)
          setAttendanceLoading(false)
          setFeesLoading(false)
          setCommunicationLoading(false)
          setProfilesLoading(false)
          await signOutSupabase()
          return
        }
        await activateUser(profile, resolutionId)
      } catch (error) {
        if (!alive || resolutionId !== authResolutionId.current) return
        const message = error instanceof Error ? error.message : 'Unable to restore your Supabase session.'
        console.error('[Supabase] Session/profile restore failed:', message)
        setSession(null)
        setAdministration(null)
        setAdministrationLoading(false)
        setAdministrationError('')
        setAdministration(null)
        setAdministrationLoading(false)
        setAdministrationError('')
        setStudents([])
        setAttendance(emptyAttendanceState)
        setFees({ invoices: [], payments: [] })
        setCommunication(emptyCommunicationState)
        setLiveProfiles([])
        setAuthError('Your account could not be verified. Please sign in again.')
        setAuthLoading(false)
        setStudentsLoading(false)
        setAttendanceLoading(false)
        setFeesLoading(false)
        setCommunicationLoading(false)
        setProfilesLoading(false)
        await signOutSupabase()
      } finally {
        if (resolutionId === authResolutionId.current && resolvingUserId.current === userId) {
          resolvingUserId.current = null
        }
      }
    }

    const { data: authListener } = client.auth.onAuthStateChange((event, authSession) => {
      window.setTimeout(() => {
        if (!alive) return
        if (event === 'PASSWORD_RECOVERY' || (authSession && isPasswordSetupPath())) {
          setAuthLoading(false)
          return
        }
        if (authSession?.user) {
          void resolveUser(authSession.user.id, authSession.user.app_metadata.camvia_account_type === 'student')
        } else {
          authResolutionId.current += 1
          studentsRequestId.current += 1
          resolvingUserId.current = null
          resolvedUserId.current = null
          setStudentUserId(null)
          resetAppStateToSignedOut({
            setSession,
            setStudents,
            setAttendance,
            setFees,
            setCommunication,
            setLiveProfiles,
            setAuthLoading,
            setStudentsLoading,
            setAttendanceLoading,
            setFeesLoading,
            setCommunicationLoading,
            setProfilesLoading,
          })
        }
      }, 0)
    })

    void client.auth.getSession().then(({ data, error }) => {
      if (!alive) return
      if (isPasswordSetupPath()) {
        setAuthLoading(false)
        return
      }
      if (error) {
        void client.auth.signOut({ scope: 'local' })
        setAuthError('Your session expired. Please sign in again.')
        setAuthLoading(false)
        setStudentsLoading(false)
        setAttendanceLoading(false)
        setFeesLoading(false)
        setCommunicationLoading(false)
        setProfilesLoading(false)
      } else if (data.session?.user) {
        void resolveUser(data.session.user.id, data.session.user.app_metadata.camvia_account_type === 'student')
      } else {
        setAuthLoading(false)
        setStudentsLoading(false)
        setAttendanceLoading(false)
        setFeesLoading(false)
        setCommunicationLoading(false)
        setProfilesLoading(false)
      }
    }).catch((error: unknown) => {
      if (!alive) return
      const message = error instanceof Error ? error.message : 'Unable to restore your Supabase session.'
      console.error('[Supabase] Session restore failed:', message)
      setAuthError('Your session could not be restored. Please sign in again.')
      setAuthLoading(false)
      setStudentsLoading(false)
      setAttendanceLoading(false)
      setFeesLoading(false)
      setCommunicationLoading(false)
      setProfilesLoading(false)
    })

    const authTimeoutTimer = window.setTimeout(() => {
      if (!alive) return
      setAuthLoading((current) => {
        if (current) {
          console.warn('[CAMVIA Auth] Session verification timed out after 5s. Falling back to login.')
          setStudentsLoading(false)
          setAttendanceLoading(false)
          setFeesLoading(false)
          setCommunicationLoading(false)
          setProfilesLoading(false)
          return false
        }
        return current
      })
    }, 5000)

    return () => {
      alive = false
      window.clearTimeout(authTimeoutTimer)
      authResolutionId.current += 1
      studentsRequestId.current += 1
      resolvingUserId.current = null
      resolvedUserId.current = null
      authListener.subscription.unsubscribe()
    }
  }, [])

  const resetForSignOut = () => {
    setParentMode(false)
    window.sessionStorage.removeItem('camvia-parent-mode')
    setStudentUserId(null)
    resolvedUserId.current = null
    setSession(null)
    setAdministration(null)
    setAdministrationLoading(false)
    setAdministrationError('')
    setAlertSnapshot({ ownerId: null, items: [] })
    setAlertsLoading(false)
    setAlertsError('')
    resetAppStateToSignedOut({
      setSession,
      setStudents,
      setAttendance,
      setFees,
      setCommunication,
      setLiveProfiles,
      setAuthLoading,
      setStudentsLoading,
      setAttendanceLoading,
      setFeesLoading,
      setCommunicationLoading,
      setProfilesLoading,
    })
  }

  return {
    session,
    studentUserId,
    parentMode,
    setParentMode,
    setSession,
    authLoading,
    authError,
    students,
    studentsLoading,
    studentsError,
    liveProfiles,
    setLiveProfiles,
    profilesLoading,
    profilesError,
    attendance,
    setAttendance,
    attendanceLoading,
    attendanceError,
    fees,
    setFees,
    feesLoading,
    feesError,
    communication,
    setCommunication,
    communicationLoading,
    communicationError,
    alertSnapshot,
    setAlertSnapshot,
    alertsLoading,
    alertsError,
    administration,
    setAdministration,
    administrationLoading,
    administrationError,
    refreshAlerts,
    refreshAdministration,
    refreshStudents,
    refreshProfiles,
    resetForSignOut,
    authResolutionId,
    resolvedUserId,
    setAttendanceLoading,
    setAttendanceError,
    setFeesLoading,
    setFeesError,
    setCommunicationLoading,
    setCommunicationError,
  }
}

type AppActionsParams = {
  session: SessionUser | null
  setSession: React.Dispatch<React.SetStateAction<SessionUser | null>>
  students: Student[]
  attendance: AttendanceState
  setAttendance: React.Dispatch<React.SetStateAction<AttendanceState>>
  setFees: React.Dispatch<React.SetStateAction<FeeState>>
  setCommunication: React.Dispatch<React.SetStateAction<CommunicationState>>
  setAdministration: React.Dispatch<React.SetStateAction<AdministrationSnapshot | null>>
  setToast: React.Dispatch<React.SetStateAction<ToastState | null>>
  refreshStudents: (owner: SessionUser, silent?: boolean) => Promise<Student[] | null>
  refreshProfiles: (owner: SessionUser, silent?: boolean) => Promise<void>
  refreshAlerts: (ownerId: string, silent?: boolean) => Promise<void>
  resolvedUserId: React.RefObject<string | null>
  authResolutionId: React.RefObject<number>
  attendanceRefreshInFlight: React.RefObject<boolean>
  setAttendanceLoading: React.Dispatch<React.SetStateAction<boolean>>
  setAttendanceError: React.Dispatch<React.SetStateAction<string>>
  setFeesLoading: React.Dispatch<React.SetStateAction<boolean>>
  setFeesError: React.Dispatch<React.SetStateAction<string>>
  setCommunicationLoading: React.Dispatch<React.SetStateAction<boolean>>
  setCommunicationError: React.Dispatch<React.SetStateAction<string>>
}

function useAppActions(params: AppActionsParams) {
  const {
    session,
    setSession,
    students,
    setAttendance,
    setFees,
    setCommunication,
    setAdministration,
    setToast,
    refreshStudents,
    refreshProfiles,
    refreshAlerts,
    resolvedUserId,
    authResolutionId,
    attendanceRefreshInFlight,
    setAttendanceLoading,
    setAttendanceError,
    setFeesLoading,
    setFeesError,
    setCommunicationLoading,
    setCommunicationError,
  } = params

  const handleSaveSchoolSettings = async (
    values: Pick<SchoolSettingsRecord, 'name' | 'short_name' | 'email' | 'phone' | 'address' | 'timezone'>,
  ) => {
    if (session?.role !== 'admin' || !session.organizationId || !session.schoolId) {
      throw new Error('Only an active school administrator can update school settings.')
    }
    try {
      const school = await saveSchoolSettings(session.organizationId, session.schoolId, values)
      setAdministration((current) => current ? { ...current, school } : current)
      setSession((current) => current ? { ...current, schoolName: school.name, schoolTimezone: school.timezone } : current)
      setToast({ type: 'success', text: 'School settings saved.' })
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      console.error('[Supabase] School settings update failed:', error instanceof Error ? error.message : 'Unknown error')
      throw error
    }
  }

  const handleSaveCampusSettings = async (
    campusId: string,
    values: Pick<CampusSettingsRecord, 'name' | 'code' | 'address' | 'status'>,
  ) => {
    if (session?.role !== 'admin' || !session.organizationId || !session.schoolId) {
      throw new Error('Only an active school administrator can update campus settings.')
    }
    try {
      const campus = await saveCampusSettings(session.organizationId, session.schoolId, campusId, values)
      setAdministration((current) => current
        ? { ...current, campuses: current.campuses.map((item) => item.id === campus.id ? campus : item) }
        : current)
      setSession((current) => current?.campusId === campus.id
        ? { ...current, campusName: campus.name }
        : current)
      setToast({ type: 'success', text: 'Campus settings saved.' })
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      console.error('[Supabase] Campus settings update failed:', error instanceof Error ? error.message : 'Unknown error')
      throw error
    }
  }

  const requireSchoolAdmin = () => {
    if (session?.role !== 'admin') {
      throw new Error('Only an active school administrator can manage user accounts.')
    }
    return session
  }

  const handleInviteSchoolUser = async (input: SchoolUserInput) => {
    const owner = requireSchoolAdmin()
    try {
      await inviteSchoolUser(input)
      await refreshProfiles(owner)
      setToast({ type: 'success', text: 'Invitation sent. The new account is listed in Users.' })
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      throw error
    }
  }

  const handleUpdateSchoolUser = async (targetUserId: string, input: SchoolUserInput) => {
    const owner = requireSchoolAdmin()
    try {
      await updateSchoolUser(targetUserId, input)
      await refreshProfiles(owner)
      setToast({ type: 'success', text: 'User account updated.' })
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      throw error
    }
  }

  const handleDeactivateSchoolUser = async (targetUserId: string) => {
    const owner = requireSchoolAdmin()
    try {
      await deactivateSchoolUser(targetUserId)
      await refreshProfiles(owner)
      setToast({ type: 'success', text: 'User deactivated. Historical records were retained.' })
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      throw error
    }
  }

  const handleAddStudent = async (payload: NewStudent, campusId: string) => {
    if (!session || (session.role !== 'admin' && session.role !== 'teacher')) {
      throw new Error('Only active administrators and teachers can add students.')
    }
    if (!campusId) throw new Error('Select an authorized campus.')

    try {
      const sanitizedPayload: NewStudent = session.role === 'teacher'
        ? {
          ...payload,
          guardian: { name: '', phone: '', email: '' },
        }
        : payload
      const createdStudent = await createLiveStudent(sanitizedPayload, campusId)
      const provision = await supabase?.functions.invoke<{ signInId: string; password?: string }>('create-student-account', { body: { studentId: createdStudent.id, action: 'ensure' } })
      const credentials = provision?.data?.password ? { signInId: provision.data.signInId, password: provision.data.password } : null
      const refreshedStudents = await refreshStudents(session)
      if (!refreshedStudents || resolvedUserId.current !== session.authUserId) {
        throw new Error('Student was created, but the current student list could not be refreshed.')
      }
      dispatchBuddyEvent('student-created')
      await refreshAlerts(session.authUserId)
      setToast({ type: credentials ? 'success' : 'info', text: credentials ? 'Student and portal account created.' : 'Student added. Portal account needs provisioning from Student Accounts.' })
      return credentials
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const errorObj = typeof error === 'object' && error !== null ? error as Record<string, unknown> : null
      console.error('[Supabase] Student creation failed:', {
        code: typeof errorObj?.code === 'string' ? errorObj.code : undefined,
        status: typeof errorObj?.status === 'number' ? errorObj.status : undefined,
        message: errorObj?.message ?? (error instanceof Error ? error.message : error),
        details: errorObj?.details,
        hint: errorObj?.hint,
      })
      throw new Error(formatRpcErrorMessage(error))
    }
  }

  const handleImportStudents = async (payload: NewStudent[], campusId: string): Promise<boolean> => {
    if (session?.role !== 'admin') {
      const msg = 'Only administrators can import students.'
      setToast({ type: 'error', text: msg })
      throw new Error(msg)
    }
    if (!campusId) {
      const msg = 'Select an authorized campus before importing.'
      setToast({ type: 'error', text: msg })
      throw new Error(msg)
    }

    try {
      const summary = await importStudentsBatch(payload, campusId)
      const refreshedStudents = await refreshStudents(session)
      if (!refreshedStudents || resolvedUserId.current !== session.authUserId) {
        throw new Error('Students were imported, but the student directory could not be refreshed.')
      }
      dispatchBuddyEvent('student-created')
      await refreshAlerts(session.authUserId)

      if (summary.rejectedRows > 0) {
        const errorDetail = summary.firstSupabaseError?.message ? ` (${summary.firstSupabaseError.message})` : ''
        setToast({
          type: 'info',
          text: `Imported ${summary.createdCount} of ${summary.totalParsedRows} students. ${summary.rejectedRows} failed${errorDetail}.`,
        })
      } else {
        setToast({
          type: 'success',
          text: `Successfully imported ${summary.createdCount} students.`,
        })
      }
      return true
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = formatRpcErrorMessage(error)
      setToast({ type: 'error', text: message })
      throw new Error(message)
    }
  }

  const handleSaveAttendance = async (submission: AttendanceSubmission): Promise<AttendanceState> => {
    if (!session) {
      throw new Error('Sign in to manage attendance.')
    }
    const attendanceClass = getAttendanceClasses(students).find((item) => item.id === submission.classId)
    if (!attendanceClass) throw new Error('This class is outside your authorized attendance scope.')
    try {
      const nextState = await saveLiveAttendance(session, attendanceClass, submission)
      setAttendance((current) => mergeAttendanceState(current, nextState))
      dispatchBuddyEvent('attendance-saved')
      void refreshAlerts(session.authUserId)
      return nextState
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      throw error
    }
  }

  const handleRefreshAttendance = async (silent = false, refreshStudentRoster = true) => {
    if (attendanceRefreshInFlight.current) return
    attendanceRefreshInFlight.current = true
    const resolutionId = authResolutionId.current
    if (!silent) setAttendanceLoading(true)
    setAttendanceError('')
    try {
      const [loadedStudents, nextAttendance] = await Promise.all([
        session && refreshStudentRoster ? refreshStudents(session, silent) : Promise.resolve(students),
        fetchAttendanceState({ role: session?.role, route: window.location.pathname }),
      ])
      if (resolutionId === authResolutionId.current) {
        setAttendance(nextAttendance)
        if (loadedStudents === null) {
          setAttendanceError('The student roster could not be loaded, so attendance classes are unavailable.')
        }
      }
    } catch (error) {
      if (resolutionId === authResolutionId.current) {
        setAttendanceError(getAttendanceErrorMessage(error))
      }
    } finally {
      attendanceRefreshInFlight.current = false
      if (!silent && resolutionId === authResolutionId.current) setAttendanceLoading(false)
    }
  }

  const handleRefreshFees = async (silent = false, studentRows = students, updateAlerts = true) => {
    if (!silent) setFeesLoading(true)
    setFeesError('')
    try {
      setFees(await fetchFeeState(studentRows))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load fees from Supabase.'
      console.error('[Supabase] Fee retry failed:', message)
      setFeesError('Fee information could not be loaded from Supabase. Please retry.')
    } finally {
      if (!silent) setFeesLoading(false)
    }
    if (session && updateAlerts) await refreshAlerts(session.authUserId, silent)
  }

  const handleRecordFeePayment = async (submission: FeePaymentSubmission): Promise<boolean> => {
    if (!session) {
      setToast({ type: 'error', text: 'Sign in to record fee payments.' })
      return false
    }
    try {
      const nextFees = await recordLiveFeePayment(students, submission)
      setFees((current) => mergeFeeState(current, nextFees))
      dispatchBuddyEvent('fee-recorded')
      setToast({ type: 'success', text: 'Payment recorded successfully.' })
      await refreshAlerts(session.authUserId)
      return true
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'Unable to record fee payment.'
      console.error('[Supabase] Fee payment failed:', message)
      setToast({ type: 'error', text: message })
      return false
    }
  }

  const handleCreateFeeInvoice = async (submission: FeeInvoiceCreationInput): Promise<boolean> => {
    if (!session) {
      setToast({ type: 'error', text: 'Sign in to create fee invoices.' })
      return false
    }
    try {
      const nextFees = await createLiveFeeInvoice(students, submission)
      setFees(nextFees)
      await refreshAlerts(session.authUserId)
      setToast({ type: 'success', text: 'Fee invoice created successfully.' })
      return true
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'Invoice could not be created. Please review the details.'
      console.error('[Supabase] Fee invoice creation failed:', error)
      setToast({ type: 'error', text: message })
      throw error
    }
  }

  const handleRefreshCommunication = async (silent = false, studentRows = students, updateAlerts = true) => {
    if (!silent) setCommunicationLoading(true)
    setCommunicationError('')
    try {
      setCommunication(await fetchCommunicationState(studentRows))
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to load parent communication from Supabase.'
      console.error('[Supabase] Communication retry failed:', message)
      setCommunicationError('Parent communication could not be loaded from Supabase. Please retry.')
    } finally {
      if (!silent) setCommunicationLoading(false)
    }
    if (session && updateAlerts) await refreshAlerts(session.authUserId, silent)
  }

  const handleSaveCommunicationDraft = async (submission: CommunicationDraftSubmission, submit: boolean): Promise<{ messageId?: string; error?: string }> => {
    if (!session) {
      return { error: 'Sign in to prepare parent communication.' }
    }
    try {
      const result = await saveLiveCommunicationDraft(submission, submit, students)
      setCommunication(result.state)
      await refreshAlerts(session.authUserId)
      return { messageId: result.messageId }
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'The communication could not be saved.'
      console.error('[Supabase] Communication save failed:', message)
      return { error: message }
    }
  }

  const handleCommunicationOperation = async (operation: CommunicationOperation): Promise<boolean> => {
    if (!session) {
      setToast({ type: 'error', text: 'Sign in to manage parent communication.' })
      return false
    }
    try {
      const nextState = await transitionCommunication(operation, students)
      setCommunication(nextState)
      if (operation.type === 'send') dispatchBuddyEvent('communication-sent')
      await refreshAlerts(session.authUserId)
      return true
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'The communication workflow action could not be completed.'
      console.error('[Supabase] Communication transition failed:', message)
      setToast({ type: 'error', text: message })
      return false
    }
  }

  const handleDeleteCommunicationDraft = async (messageId: string, reason: string): Promise<boolean> => {
    if (!session) {
      setToast({ type: 'error', text: 'Sign in to manage parent communication.' })
      return false
    }
    try {
      setCommunication(await deleteCommunicationDraft(messageId, reason, students))
      await refreshAlerts(session.authUserId)
      setToast({ type: 'success', text: 'Communication draft moved to Trash.' })
      return true
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'The communication draft could not be moved to Trash.'
      console.error('[Supabase] Communication draft move to trash failed:', message)
      setToast({ type: 'error', text: message })
      return false
    }
  }

  const handleCorrectAttendanceSession = async (payload: {
    sessionId: string
    records: Array<{ student_id: string; status: 'PRESENT' | 'ABSENT' | 'LATE'; note?: string }>
    reason: string
  }): Promise<void> => {
    if (!session) {
      setToast({ type: 'error', text: 'Sign in to manage attendance.' })
      return
    }
    try {
      const updated = await correctAttendanceSession(payload, {
        role: session.role,
        route: window.location.pathname,
      })
      setAttendance((current) => mergeAttendanceState(current, updated))
      setToast({ type: 'success', text: 'Attendance session corrected successfully.' })
      dispatchBuddyEvent('attendance-saved')
    } catch (error) {
      dispatchBuddyEvent('operation-error')
      const message = error instanceof Error ? error.message : 'Failed to correct attendance session.'
      console.error('[Supabase] Attendance correction failed:', message)
      setToast({ type: 'error', text: message })
      throw error
    }
  }


  return {
    handleSaveSchoolSettings,
    handleSaveCampusSettings,
    handleInviteSchoolUser,
    handleUpdateSchoolUser,
    handleDeactivateSchoolUser,
    handleAddStudent,
    handleImportStudents,
    handleSaveAttendance,
    handleRefreshAttendance,
    handleRefreshFees,
    handleRecordFeePayment,
    handleCreateFeeInvoice,
    handleRefreshCommunication,
    handleSaveCommunicationDraft,
    handleCommunicationOperation,
    handleDeleteCommunicationDraft,
    handleCorrectAttendanceSession,
  }
}

function useAppTour() {
  const [walkthroughState, setWalkthroughState] = useState<Record<Role, boolean>>(() =>
    readLocalStorage<Record<Role, boolean>>(walkthroughStorageKey, defaultWalkthroughState),
  )
  const [tourOpen, setTourOpen] = useState(false)
  const [activeTourRole, setActiveTourRole] = useState<Role | null>(null)

  useEffect(() => {
    window.localStorage.removeItem('edupulse_attendance')
    window.localStorage.removeItem(legacyFeesStorageKey)
  }, [])

  useEffect(() => {
    window.localStorage.setItem(walkthroughStorageKey, JSON.stringify(walkthroughState))
  }, [walkthroughState])

  const handleCompleteTour = (role: Role) => {
    setWalkthroughState((current) => ({ ...current, [role]: true }))
    setTourOpen(false)
    setActiveTourRole(null)
  }

  const handleRestartTour = (role: Role) => {
    setActiveTourRole(role)
    setTourOpen(true)
  }

  const startTourForRole = (role: Role) => {
    setActiveTourRole(role)
    setTourOpen(!walkthroughState[role])
  }

  const handleCloseTour = () => {
    setTourOpen(false)
    setActiveTourRole(null)
  }

  return {
    tourOpen,
    activeTourRole,
    handleCloseTour,
    handleCompleteTour,
    handleRestartTour,
    startTourForRole,
  }
}

function useAppToast() {
  const [toast, setToast] = useState<ToastState | null>(null)

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(null), 2800)
    return () => window.clearTimeout(timeout)
  }, [toast])

  return { toast, setToast }
}

type VisibleAlertsParams = {
  alertSnapshot: { ownerId: string | null; items: AlertItem[] }
  session: SessionUser | null
  students: Student[]
  alertsLoading: boolean
  alertsError: string
}

function computeVisibleAlerts(params: VisibleAlertsParams) {
  const { alertSnapshot, session, students, alertsLoading, alertsError } = params
  const isOwner = alertSnapshot.ownerId === session?.authUserId
  if (!isOwner) {
    return {
      visibleAlerts: [] as AlertItem[],
      visibleAlertsLoading: true,
      visibleAlertsError: '',
    }
  }

  const activeStudentIds = new Set(students.filter((student) => student.status === 'Active').map((student) => student.id))
  const activeAttendanceClassKeys = new Set(
    getAttendanceClasses(students).map((attendanceClass) => `${attendanceClass.campusId}::${attendanceClass.className}::${attendanceClass.section}`),
  )
  const visibleAlerts = alertSnapshot.items.filter((alert) => {
    if (alert.studentId) return activeStudentIds.has(alert.studentId)
    return alert.sourceType !== 'ATTENDANCE' || activeAttendanceClassKeys.has(alert.sourceId)
  })

  return {
    visibleAlerts,
    visibleAlertsLoading: alertsLoading,
    visibleAlertsError: alertsError,
  }
}

type AppAuthHandlersParams = {
  session: SessionUser | null
  setParentMode: React.Dispatch<React.SetStateAction<boolean>>
  students: Student[]
  startTourForRole: (role: Role) => void
  resetForSignOut: () => void
  setToast: React.Dispatch<React.SetStateAction<ToastState | null>>
  refreshAlerts: (ownerId: string, silent?: boolean) => Promise<void>
  refreshStudents: (owner: SessionUser, silent?: boolean) => Promise<Student[] | null>
  refreshProfiles: (owner: SessionUser, silent?: boolean) => Promise<void>
  refreshAdministration: (owner: SessionUser, silent?: boolean) => Promise<void>
  handleRefreshAttendance: (silent?: boolean, refreshStudentRoster?: boolean) => Promise<void>
  handleRefreshFees: (silent?: boolean, studentRows?: Student[], updateAlerts?: boolean) => Promise<void>
  handleRefreshCommunication: (silent?: boolean, studentRows?: Student[], updateAlerts?: boolean) => Promise<void>
}

function useAppAuthHandlers(params: AppAuthHandlersParams) {
  const {
    session,
    setParentMode,
    students,
    startTourForRole,
    resetForSignOut,
    setToast,
    refreshAlerts,
    refreshStudents,
    refreshProfiles,
    refreshAdministration,
    handleRefreshAttendance,
    handleRefreshFees,
    handleRefreshCommunication,
  } = params

  const handleLogin = async (identifier: string, password: string, parent = false): Promise<{ role?: Role; student?: boolean; error?: string; lockWaitSeconds?: number }> => {
    if (!isSupabaseConfigured) {
      return { error: 'Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before enabling login.' }
    }

    const result = await signInWithIdentifier(identifier, password)

    if (result.success && result.student) {
      setParentMode(parent)
      if (parent) window.sessionStorage.setItem('camvia-parent-mode', 'true')
      else window.sessionStorage.removeItem('camvia-parent-mode')
      return { student: true }
    }

    if (parent && result.success) {
      await signOutSupabase()
      return { error: 'Use a student ID and password for parent access.' }
    }

    if (!result.success || !result.profile) {
      return { error: result.error ?? 'Unable to sign in with Supabase Auth.', lockWaitSeconds: result.lockWaitSeconds }
    }

    const role = normalizeRole(result.profile.role)
    startTourForRole(role)
    return { role }
  }

  const handleLogout = async () => {
    try {
      await signOutSupabase()
      resetForSignOut()
      setToast({ type: 'info', text: 'You have been logged out.' })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unable to log out.'
      setToast({ type: 'error', text: message })
    }
  }

  const handleRefreshAlerts = async () => {
    if (session) await refreshAlerts(session.authUserId)
  }

  const handleRefreshAll = async (silent = false) => {
    if (!session) return
    const refreshedStudents = await refreshStudents(session, silent)
    const studentsForRefresh = refreshedStudents ?? students
    await Promise.allSettled([
      handleRefreshAttendance(silent, false),
      handleRefreshFees(silent, studentsForRefresh, false),
      handleRefreshCommunication(silent, studentsForRefresh, false),
      refreshAlerts(session.authUserId, silent),
      refreshProfiles(session, silent),
      refreshAdministration(session, silent),
    ])
  }

  return {
    handleLogin,
    handleLogout,
    handleRefreshAlerts,
    handleRefreshAll,
  }
}

function RoleDefaultNavigate({ session }: Readonly<{ session: SessionUser | null }>) {
  return <Navigate to={session ? defaultDashboardForRole(session.role) : '/login'} replace />
}

function AppToast({ toast }: Readonly<{ toast: ToastState | null }>) {
  if (!toast) return null
  return (
    <output className={`toast toast-${toast.type}`} aria-live="polite">
      {toast.text}
    </output>
  )
}

function PageLoadingState({ message, compact = false }: Readonly<{ message: string; compact?: boolean }>) {
  return (
    <output className={`page-loading-state${compact ? ' page-loading-state--compact' : ''}`} aria-busy="true">
      <img className="page-loading-logo" src={camviaLightLogo} alt="" />
      <span className="page-loading-spinner" aria-hidden="true" />
      <span className="page-loading-message">{message}</span>
    </output>
  )
}

function App() {
  const {
    session,
    studentUserId,
    parentMode,
    setParentMode,
    setSession,
    authLoading,
    authError,
    students,
    studentsLoading,
    studentsError,
    liveProfiles,
    profilesLoading,
    attendance,
    setAttendance,
    attendanceLoading,
    attendanceError,
    fees,
    setFees,
    feesLoading,
    communication,
    setCommunication,
    communicationLoading,
    alertSnapshot,
    alertsLoading,
    administration,
    setAdministration,
    administrationLoading,
    refreshAlerts,
    refreshAdministration,
    refreshStudents,
    refreshProfiles,
    resetForSignOut,
    authResolutionId,
    resolvedUserId,
    setAttendanceLoading,
    setAttendanceError,
    setFeesLoading,
    setFeesError,
    setCommunicationLoading,
    setCommunicationError,
    feesError,
    profilesError,
    communicationError,
    administrationError,
    alertsError,
  } = useAppSessionManager()

  const {
    tourOpen,
    activeTourRole,
    handleCloseTour,
    handleCompleteTour,
    handleRestartTour,
    startTourForRole,
  } = useAppTour()

  const { toast, setToast } = useAppToast()
  const attendanceRefreshInFlight = useRef(false)

  const {
    handleSaveSchoolSettings,
    handleSaveCampusSettings,
    handleInviteSchoolUser,
    handleUpdateSchoolUser,
    handleDeactivateSchoolUser,
    handleAddStudent,
    handleImportStudents,
    handleSaveAttendance,
    handleRefreshAttendance,
    handleRefreshFees,
    handleRecordFeePayment,
    handleCreateFeeInvoice,
    handleRefreshCommunication,
    handleSaveCommunicationDraft,
    handleCommunicationOperation,
    handleDeleteCommunicationDraft,
    handleCorrectAttendanceSession,
  } = useAppActions({
    session,
    setSession,
    students,
    attendance,
    setAttendance,
    setFees,
    setCommunication,
    setAdministration,
    setToast,
    refreshStudents,
    refreshProfiles,
    refreshAlerts,
    resolvedUserId,
    authResolutionId,
    attendanceRefreshInFlight,
    setAttendanceLoading,
    setAttendanceError,
    setFeesLoading,
    setFeesError,
    setCommunicationLoading,
    setCommunicationError,
  })

  const {
    handleLogin,
    handleLogout,
    handleRefreshAlerts,
    handleRefreshAll,
  } = useAppAuthHandlers({
    session,
    setParentMode,
    students,
    startTourForRole,
    resetForSignOut,
    setToast,
    refreshAlerts,
    refreshStudents,
    refreshProfiles,
    refreshAdministration,
    handleRefreshAttendance,
    handleRefreshFees,
    handleRefreshCommunication,
  })

  const refreshAllRef = useRef(handleRefreshAll)
  const backgroundRefreshInFlight = useRef(false)
  const lastBackgroundRefreshAt = useRef(0)

  useEffect(() => {
    refreshAllRef.current = handleRefreshAll
  }, [handleRefreshAll])

  useEffect(() => {
    if (!session?.authUserId) return

    const refreshWhenVisible = () => {
      const now = Date.now()
      const initialDataLoading = studentsLoading || attendanceLoading || feesLoading ||
        communicationLoading || alertsLoading || profilesLoading || administrationLoading
      if (
        document.visibilityState !== 'visible' ||
        initialDataLoading ||
        backgroundRefreshInFlight.current ||
        now - lastBackgroundRefreshAt.current < 60_000
      ) return
      backgroundRefreshInFlight.current = true
      lastBackgroundRefreshAt.current = now
      void refreshAllRef.current(true).finally(() => {
        backgroundRefreshInFlight.current = false
      })
    }

    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [
    session?.authUserId,
    studentsLoading,
    attendanceLoading,
    feesLoading,
    communicationLoading,
    alertsLoading,
    profilesLoading,
    administrationLoading,
  ])

  const {
    visibleAlerts,
    visibleAlertsLoading,
    visibleAlertsError,
  } = computeVisibleAlerts({
    alertSnapshot,
    session,
    students,
    alertsLoading,
    alertsError,
  })

  return (
    <BrowserRouter>
      <AuthRedirectHandler />
      <Suspense fallback={<PageLoadingState message="Loading page…" />}>
        <AskCamviaProvider
          key={session?.authUserId ?? 'anonymous'}
          user={session}
          students={students}
          attendance={attendance}
          attendanceLoading={attendanceLoading}
          attendanceError={attendanceError}
          fees={fees}
          communication={communication}
          alerts={visibleAlerts}
          alertsLoading={visibleAlertsLoading}
          alertsError={visibleAlertsError}
        >
          <Routes>
            <Route path="/parent-portal" element={studentUserId
              ? <ParentPortal key={studentUserId} onLogout={handleLogout} />
              : authLoading ? <PageLoadingState message="Checking session..." /> : <Navigate to="/parent-login" replace />} />
            <Route path="/student-portal" element={studentUserId
              ? parentMode ? <Navigate to="/parent-portal" replace /> : <StudentPortal key={studentUserId} onLogout={handleLogout} />
              : authLoading ? <PageLoadingState message="Checking session..." /> : <Navigate to="/login" replace />} />
            <Route path="/parent-login" element={studentUserId ? <Navigate to="/parent-portal" replace /> : <LoginPage parentOnly onLogin={handleLogin} loading={authLoading} authError={authError} />} />
            <Route path="/login" element={studentUserId ? <Navigate to={parentMode ? '/parent-portal' : '/student-portal'} replace /> : <LoginPage onLogin={handleLogin} loading={authLoading} authError={authError} />} />
            <Route path="/set-password" element={<SetPasswordPage mode="invite" />} />
            <Route path="/reset-password" element={<SetPasswordPage mode="reset" />} />
            <Route path="/auth/callback" element={<AuthCallbackHandler />} />
            <Route path="/register/:token" element={<PublicRegistrationPage />} />

            <Route element={studentUserId ? <Navigate to={parentMode ? '/parent-portal' : '/student-portal'} replace /> : <ProtectedRoute user={session} loading={authLoading} />}>
              <Route
                element={
                  <AppShell
                    user={session}
                    profiles={liveProfiles}
                    profilesLoading={profilesLoading}
                    alerts={visibleAlerts}
                    alertsLoading={visibleAlertsLoading}
                    onLogout={handleLogout}
                    tourOpen={tourOpen}
                    activeTourRole={activeTourRole}
                    onCloseTour={handleCloseTour}
                    onCompleteTour={handleCompleteTour}
                    onRestartTour={handleRestartTour}
                  />
                }
              >
                <Route path="/" element={<RoleDefaultNavigate session={session} />} />
                <Route path="/dashboard" element={<DashboardPage user={session!} students={students} studentsLoading={studentsLoading} attendance={attendance} attendanceLoading={attendanceLoading} attendanceError={attendanceError} onRetry={handleRefreshAttendance} fees={fees} feesLoading={feesLoading} feesError={feesError} onRetryFees={handleRefreshFees} communication={communication} alerts={visibleAlerts} alertsLoading={visibleAlertsLoading} alertsError={visibleAlertsError} onRetryAlerts={handleRefreshAlerts} profiles={liveProfiles} profilesLoading={profilesLoading} profilesError={profilesError} academicYear={administration?.school.academic_year ?? null} />} />
                <Route path="/finance/dashboard" element={<DashboardPage user={session!} students={students} studentsLoading={studentsLoading} attendance={attendance} attendanceLoading={attendanceLoading} attendanceError={attendanceError} onRetry={handleRefreshAttendance} fees={fees} feesLoading={feesLoading} feesError={feesError} onRetryFees={handleRefreshFees} communication={communication} alerts={visibleAlerts} alertsLoading={visibleAlertsLoading} alertsError={visibleAlertsError} onRetryAlerts={handleRefreshAlerts} profiles={liveProfiles} profilesLoading={profilesLoading} profilesError={profilesError} academicYear={administration?.school.academic_year ?? null} />} />
                <Route path="/teacher/dashboard" element={<DashboardPage user={session!} students={students} studentsLoading={studentsLoading} attendance={attendance} attendanceLoading={attendanceLoading} attendanceError={attendanceError} onRetry={handleRefreshAttendance} fees={fees} feesLoading={feesLoading} feesError={feesError} onRetryFees={handleRefreshFees} communication={communication} alerts={visibleAlerts} alertsLoading={visibleAlertsLoading} alertsError={visibleAlertsError} onRetryAlerts={handleRefreshAlerts} profiles={liveProfiles} profilesLoading={profilesLoading} profilesError={profilesError} academicYear={administration?.school.academic_year ?? null} />} />
                <Route
                  path="/students"
                  element={
                    <StudentsPage
                      key={`${session?.authUserId}:${session?.organizationId}:${session?.schoolId}`}
                      user={session!}
                      onAddStudent={handleAddStudent}
                      onImportStudents={handleImportStudents}
                      onRefresh={() => refreshStudents(session!)}
                    />
                  }
                />
                <Route
                  path="/students/:studentId"
                  element={<StudentDetailPage user={session!} attendance={attendance} attendanceLoading={attendanceLoading} attendanceError={attendanceError} fees={fees} feesLoading={feesLoading} feesError={feesError} onRetryFees={handleRefreshFees} communication={communication} users={liveProfiles} alerts={visibleAlerts} alertsLoading={visibleAlertsLoading} alertsError={visibleAlertsError} onRefresh={() => refreshStudents(session!)} />}
                />
                <Route
                  path="/attendance"
                  element={<AttendanceRoute user={session!} students={students} attendance={attendance} loading={attendanceLoading} error={attendanceError} onRetry={handleRefreshAttendance} onRefresh={handleRefreshAttendance} onCorrectAttendance={handleCorrectAttendanceSession} />}
                />
                <Route
                  path="/statements/attendance"
                  element={<StatementsPage user={session!} students={students} studentsLoading={studentsLoading} studentsError={studentsError} onRetryStudents={() => refreshStudents(session!)} kind="attendance" />}
                />
                <Route
                  path="/attendance/take/:classId"
                  element={<TakeAttendancePage user={session!} students={students} attendance={attendance} loading={attendanceLoading} error={attendanceError} onRetry={handleRefreshAttendance} onSave={handleSaveAttendance} onRefresh={handleRefreshAttendance} onCorrectAttendance={handleCorrectAttendanceSession} />}
                />
                <Route path="/fees" element={<FeesPage user={session!} students={students} feeState={fees} feeLoading={feesLoading} feeError={feesError} onRetry={handleRefreshFees} onRefresh={handleRefreshFees} schoolUsers={liveProfiles} onRecordPayment={handleRecordFeePayment} onCreateInvoice={handleCreateFeeInvoice} />} />
                <Route
                  path="/statements/account"
                  element={<StatementsPage user={session!} students={students} studentsLoading={studentsLoading} studentsError={studentsError} onRetryStudents={() => refreshStudents(session!)} kind="account" />}
                />
                <Route path="/fees/:studentId" element={<FeeStudentDetailPage user={session!} students={students} feeState={fees} feeLoading={feesLoading} feeError={feesError} onRetry={handleRefreshFees} onRefresh={handleRefreshFees} schoolUsers={liveProfiles} onRecordPayment={handleRecordFeePayment} onCreateInvoice={handleCreateFeeInvoice} />} />
                <Route path="/notices" element={session?.role === 'finance' ? null : <NoticesPage user={session} students={students} />} />
                <Route path="/communication" element={<CommunicationPage user={session!} students={students} state={communication} attendance={attendance} fees={fees} users={liveProfiles} loading={communicationLoading} loadError={communicationError} onRetry={handleRefreshCommunication} onRefresh={handleRefreshCommunication} onSaveDraft={handleSaveCommunicationDraft} onOperation={handleCommunicationOperation} onDeleteDraft={handleDeleteCommunicationDraft} />} />
                <Route path="/alerts" element={<AlertsPage user={session!} alerts={visibleAlerts} loading={visibleAlertsLoading} error={visibleAlertsError} onRetry={handleRefreshAlerts} />} />
                <Route path="/approvals" element={<ApprovalsPage user={session!} students={students} communication={communication} loading={communicationLoading} error={communicationError} onRetry={handleRefreshCommunication} onOperation={handleCommunicationOperation} />} />
                <Route path="/ask-edu" element={buddyEnabled ? <AskEduPage /> : <RoleDefaultNavigate session={session} />} />
                <Route path="/reports" element={session ? <ReportsPage key={session.authUserId} user={session} /> : null} />
                <Route path="/my-classes" element={<MyClassesPage user={session!} students={students} attendance={attendance} attendanceLoading={attendanceLoading} attendanceError={attendanceError} onRetry={handleRefreshAttendance} />} />
                <Route path="/homework" element={session?.role === 'finance' ? null : <HomeworkPage mode="staff" user={session!} />} />
                <Route path="/assessments" element={session?.role === 'finance' ? null : <AssessmentsPage mode="staff" user={session!} />} />
                <Route path="/student-accounts" element={session?.role === 'admin' || session?.role === 'principal' ? <StudentAccountBackfillPage /> : null} />
                <Route path="/timetable" element={<TimetablePage mode="staff" user={session!} />} />
                <Route path="/school-setup" element={session?.role === 'admin' ? <SchoolSetupPage /> : null} />
                <Route path="/school-calendar" element={session?.role === 'admin' ? <SchoolCalendarPage /> : null} />
                <Route path="/staff-attendance" element={session?.role === 'admin' || session?.role === 'principal' ? <TeacherAttendancePage user={session} /> : null} />
                <Route path="/my-id-card" element={session?.role === 'teacher' ? <section className="dashboard-page"><TeacherIdCardPanel userId={session.authUserId} showHistory /></section> : null} />
                <Route
                  path="/administration"
                  element={
                    session?.role === 'admin' ? <AdministrationPage
                      user={session}
                      snapshot={administration}
                      loading={administrationLoading}
                      error={administrationError}
                      profiles={liveProfiles}
                      profilesLoading={profilesLoading}
                      profilesError={profilesError}
                      onRetryProfiles={() => refreshProfiles(session)}
                      onRetry={() => refreshAdministration(session)}
                      onSaveSchool={handleSaveSchoolSettings}
                      onSaveCampus={handleSaveCampusSettings}
                      onInviteUser={handleInviteSchoolUser}
                      onUpdateUser={handleUpdateSchoolUser}
                      onDeactivateUser={handleDeactivateSchoolUser}
                    /> : null
                  }
                />
                <Route
                  path="/users"
                  element={session?.role === 'admin' ? <ProfilesDirectoryPage
                    user={session}
                    profiles={liveProfiles}
                    campuses={administration?.campuses ?? []}
                    loading={profilesLoading}
                    error={profilesError}
                    onRetry={() => refreshProfiles(session)}
                    onInviteUser={handleInviteSchoolUser}
                    onUpdateUser={handleUpdateSchoolUser}
                    onDeactivateUser={handleDeactivateSchoolUser}
                  /> : null}
                />
                <Route
                  path="/teachers"
                  element={session?.role === 'admin' ? <TeachersDirectoryPage
                    user={session}
                    profiles={liveProfiles}
                    campuses={administration?.campuses ?? []}
                    loading={profilesLoading}
                    error={profilesError}
                    onRetry={() => refreshProfiles(session)}
                    onInviteUser={handleInviteSchoolUser}
                    onUpdateUser={handleUpdateSchoolUser}
                    onDeactivateUser={handleDeactivateSchoolUser}
                  /> : null}
                />
                <Route
                  path="/trash"
                  element={session?.role === 'admin' ? <TrashPage onRefreshAll={handleRefreshAll} /> : null}
                />
              </Route>
            </Route>

            <Route path="*" element={studentUserId ? <Navigate to={parentMode ? '/parent-portal' : '/student-portal'} replace /> : <RoleDefaultNavigate session={session} />} />
          </Routes>
        </AskCamviaProvider>
      </Suspense>

      <AppToast toast={toast} />
    </BrowserRouter>
  )
}

function ProtectedRoute({ user, loading }: Readonly<{ user: SessionUser | null; loading: boolean }>) {
  const location = useLocation()

  if (loading) {
    return <PageLoadingState message="Checking your secure session…" />
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  const route = location.pathname
  const allowed = allowedRoutes[user.role].filter((path) => buddyEnabled || path !== '/ask-edu')
  const isStudentDetailRoute = route.startsWith('/students/') && route !== '/students/'
  const isAttendanceTakeRoute = route.startsWith('/attendance/take/')
  const isFeeDetailRoute = route.startsWith('/fees/') && route !== '/fees/'

  if (!allowed.includes(route) &&
    !(isStudentDetailRoute && allowed.includes('/students')) &&
    !(isAttendanceTakeRoute && allowed.includes('/attendance')) &&
    !(isFeeDetailRoute && allowed.includes('/fees'))) {
    return <Navigate to={defaultDashboardForRole(user.role)} replace />
  }

  return <Outlet />
}

function handleHashAuthRedirect(hash: string, pathname: string, navigate: NavigateFunction) {
  const params = new URLSearchParams(hash.substring(1))
  const type = params.get('type')
  const error = params.get('error') || params.get('error_code')
  const errorDescription = params.get('error_description')

  if (type === 'invite' && pathname !== '/set-password') {
    void navigate({ pathname: '/set-password', hash }, { replace: true })
    return
  }

  if (type === 'recovery' && pathname !== '/reset-password') {
    void navigate({ pathname: '/reset-password', hash }, { replace: true })
    return
  }

  if (error && (pathname === '/' || pathname === '/login')) {
    if (hash.includes('invite') || (errorDescription && /invite/i.test(errorDescription))) {
      void navigate({ pathname: '/set-password', hash }, { replace: true })
      return
    }
    if (hash.includes('recovery') || (errorDescription && /password|reset|recovery/i.test(errorDescription))) {
      void navigate({ pathname: '/reset-password', hash }, { replace: true })
    }
  }
}

function handleSearchAuthRedirect(search: string, pathname: string, navigate: NavigateFunction) {
  const searchParams = new URLSearchParams(search)
  const code = searchParams.get('code')
  const error = searchParams.get('error')
  const errorDescription = searchParams.get('error_description')

  if (code && pathname === '/') {
    void navigate({ pathname: '/auth/callback', search }, { replace: true })
    return
  }

  if (error && (pathname === '/' || pathname === '/login')) {
    if (errorDescription && /invite/i.test(errorDescription)) {
      void navigate({ pathname: '/set-password', search }, { replace: true })
    }
  }
}

function AuthRedirectHandler() {
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    const hash = window.location.hash
    if (hash?.length > 1) {
      handleHashAuthRedirect(hash, location.pathname, navigate)
    }

    const search = window.location.search
    if (search?.length > 1) {
      handleSearchAuthRedirect(search, location.pathname, navigate)
    }
  }, [location.pathname, navigate])

  return null
}

async function handleAuthCallbackCode(code: string): Promise<string | null> {
  if (!supabase) return null
  try {
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
    if (exchangeError) throw exchangeError
    return null
  } catch (err) {
    return err instanceof Error ? err.message : 'Unable to verify authentication link.'
  }
}

async function handleAuthCallbackSession(): Promise<{ hasSession: boolean; error?: string }> {
  if (!supabase) return { hasSession: false }
  try {
    const { data: { session } } = await supabase.auth.getSession()
    return { hasSession: Boolean(session) }
  } catch {
    return { hasSession: false, error: 'Unable to verify your authentication session. Please request a new link.' }
  }
}

async function resolveAuthCallback(
  params: URLSearchParams,
  search: string,
  navigate: NavigateFunction,
): Promise<string | null> {
  const error = params.get('error') || params.get('error_code')
  if (error) {
    const errorDescription = params.get('error_description')
    return errorDescription
      ? decodeURIComponent(errorDescription.replaceAll('+', ' '))
      : 'Authentication link is invalid or has expired.'
  }

  const code = new URLSearchParams(search).get('code')
  if (code) {
    const codeError = await handleAuthCallbackCode(code)
    if (codeError) return codeError
  }

  const type = params.get('type')
  if (type === 'invite') {
    void navigate({ pathname: '/set-password', hash: window.location.hash }, { replace: true })
    return null
  }
  if (type === 'recovery') {
    void navigate({ pathname: '/reset-password', hash: window.location.hash }, { replace: true })
    return null
  }

  const { hasSession, error: sessionError } = await handleAuthCallbackSession()
  if (sessionError) return sessionError
  if (hasSession) {
    void navigate('/set-password', { replace: true })
    return null
  }

  void navigate('/login', { replace: true })
  return null
}

function AuthCallbackHandler() {
  const navigate = useNavigate()
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    let active = true

    const processAuth = async () => {
      const hash = window.location.hash
      const search = window.location.search
      const params = new URLSearchParams(hash ? hash.substring(1) : search)
      const err = await resolveAuthCallback(params, search, navigate)
      if (active && err) {
        setErrorMessage(err)
      }
    }

    void processAuth()

    return () => {
      active = false
    }
  }, [navigate])

  if (errorMessage) {
    return (
      <div className="login-page">
        <div className="login-panel" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '60px 32px', textAlign: 'center' }}>
          <AlertTriangle size={54} color="#e04848" style={{ marginBottom: '20px' }} />
          <h2 style={{ fontSize: '26px', fontWeight: 800, marginBottom: '12px' }}>Authentication Error</h2>
          <p style={{ color: '#556987', maxWidth: '440px', marginBottom: '24px', fontSize: '15px', lineHeight: 1.5 }}>
            {errorMessage}
          </p>
          <button type="button" className="primary-button" style={{ maxWidth: '240px' }} onClick={() => navigate('/login', { replace: true })}>
            Return to Sign In
          </button>
        </div>
      </div>
    )
  }

  return (
    <PageLoadingState message="Verifying your security credentials…" />
  )
}

function getInitialPasswordSetupError(): string {
  if (typeof window === 'undefined') return ''
  if (!supabase) return 'Supabase is not configured in this environment.'
  const hash = window.location.hash
  const search = window.location.search
  const params = new URLSearchParams(hash ? hash.substring(1) : search)
  const errorParam = params.get('error') || params.get('error_code')
  const errorDesc = params.get('error_description')
  if (errorParam) {
    return errorDesc
      ? decodeURIComponent(errorDesc.replaceAll('+', ' '))
      : 'This link is invalid or has expired. Please contact your administrator.'
  }
  return ''
}

function getInitialPasswordSetupStatus(): 'checking' | 'ready' | 'success' | 'expired' {
  if (typeof window === 'undefined') return 'checking'
  if (!supabase) return 'expired'
  const hash = window.location.hash
  const search = window.location.search
  const params = new URLSearchParams(hash ? hash.substring(1) : search)
  const errorParam = params.get('error') || params.get('error_code')
  return errorParam ? 'expired' : 'checking'
}

function usePasswordSetupSession(mode: 'invite' | 'reset') {
  const [errorMessage, setErrorMessage] = useState<string>(getInitialPasswordSetupError)
  const [status, setStatus] = useState<'checking' | 'ready' | 'success' | 'expired'>(getInitialPasswordSetupStatus)
  const [userEmail, setUserEmail] = useState<string | null>(null)

  useEffect(() => {
    if (status === 'expired' || !supabase) return
    let active = true
    let timer: number | undefined
    const client = supabase

    const checkSession = async () => {
      try {
        const { data: { session } } = await client.auth.getSession()
        if (session?.user) {
          if (!active) return
          setUserEmail(session.user.email ?? null)
          setStatus('ready')
          return
        }
      } catch {
        // Fall through to polling attempts.
      }

      let attempts = 0
      timer = window.setInterval(async () => {
        attempts += 1
        try {
          const { data: { session: delayedSession } } = await client.auth.getSession()
          if (delayedSession?.user) {
            window.clearInterval(timer)
            if (!active) return
            setUserEmail(delayedSession.user.email ?? null)
            setStatus('ready')
            return
          }
        } catch {
          // Continue until max attempts reached.
        }
        if (attempts >= 5) {
          window.clearInterval(timer)
          if (!active) return
          setStatus('expired')
          setErrorMessage(
            mode === 'invite'
              ? 'This invitation link is invalid, expired, or has already been used. Please contact your school administrator to request a new invitation.'
              : 'This password reset link is invalid or has expired. Please request a new password reset link from the sign in page.'
          )
        }
      }, 500)
    }

    void checkSession()

    const { data: authListener } = client.auth.onAuthStateChange((_event, session) => {
      if (session?.user && active) {
        setUserEmail(session.user.email ?? null)
        setStatus('ready')
      }
    })

    return () => {
      active = false
      if (timer !== undefined) window.clearInterval(timer)
      authListener?.subscription.unsubscribe()
    }
  }, [mode, status])

  return { status, setStatus, userEmail, errorMessage, setErrorMessage }
}

function PasswordSetupExpiredView({
  mode,
  errorMessage,
  onNavigateLogin,
}: Readonly<{
  mode: 'invite' | 'reset'
  errorMessage: string
  onNavigateLogin: () => void
}>) {
  const expiredTitle = mode === 'invite' ? 'Invitation Expired' : 'Link Expired'
  const expiredIntro = errorMessage || (mode === 'invite'
    ? 'This invitation link is invalid or has expired. Please contact your school administrator to receive a new invitation.'
    : 'This password reset link is invalid or has expired. Please request a new password reset link.')

  return (
    <div className="status-card error">
      <div className="login-header">
        <p className="eyebrow" style={{ color: '#e04848' }}>Access Notice</p>
        <h2>{expiredTitle}</h2>
        <p className="login-intro">{expiredIntro}</p>
      </div>
      <div className="status-card-actions">
        <button
          type="button"
          className="primary-button"
          onClick={onNavigateLogin}
        >
          Return to Sign In
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function PasswordSetupSuccessView({
  onNavigateLogin,
}: Readonly<{
  onNavigateLogin: () => void
}>) {
  return (
    <div className="status-card success">
      <div className="login-header">
        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', width: '56px', height: '56px', borderRadius: '50%', background: '#eaf8f1', color: '#16834d', marginBottom: '16px' }}>
          <CheckCircle2 size={32} />
        </div>
        <p className="eyebrow" style={{ color: '#16834d' }}>Setup Complete</p>
        <h2>Password Saved</h2>
        <p className="login-intro">
          Your password has been configured successfully. You can now sign in to your CAMVIA account.
        </p>
      </div>
      <div className="status-card-actions">
        <button
          type="button"
          className="primary-button"
          onClick={onNavigateLogin}
        >
          Proceed to Sign In
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  )
}

function PasswordRequirementItem({ valid, label }: Readonly<{ valid: boolean; label: string }>) {
  return (
    <li className={valid ? 'valid' : 'invalid'}>
      <CheckCircle2 size={14} aria-hidden="true" /> {label}
    </li>
  )
}

function PasswordRequirementsList({
  hasMinLength,
  hasUppercase,
  hasLowercase,
  hasNumber,
  passwordsMatch,
}: Readonly<{
  hasMinLength: boolean
  hasUppercase: boolean
  hasLowercase: boolean
  hasNumber: boolean
  passwordsMatch: boolean
}>) {
  return (
    <div className="password-requirements">
      <p className="requirements-title">Password must contain:</p>
      <ul>
        <PasswordRequirementItem valid={hasMinLength} label="At least 8 characters" />
        <PasswordRequirementItem valid={hasUppercase} label="At least one uppercase letter" />
        <PasswordRequirementItem valid={hasLowercase} label="At least one lowercase letter" />
        <PasswordRequirementItem valid={hasNumber} label="At least one number" />
        <PasswordRequirementItem valid={passwordsMatch} label="Passwords match" />
      </ul>
    </div>
  )
}

type PasswordSetupActiveFormProps = Readonly<{
  mode: 'invite' | 'reset'
  userEmail: string | null
  onSuccess: () => void
}>

function PasswordSetupActiveForm({ mode, userEmail, onSuccess }: PasswordSetupActiveFormProps) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  const hasMinLength = password.length >= 8
  const hasUppercase = /[A-Z]/.test(password)
  const hasLowercase = /[a-z]/.test(password)
  const hasNumber = /\d/.test(password)
  const passwordsMatch = password.length > 0 && password === confirmPassword
  const isFormValid = hasMinLength && hasUppercase && hasLowercase && hasNumber && passwordsMatch

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!isFormValid || submitting) return

    setSubmitting(true)
    setErrorMessage('')

    try {
      const result = await updateUserPassword(password)
      if (!result.success) {
        setErrorMessage(result.error ?? 'Unable to set password. Please try again.')
        setSubmitting(false)
        return
      }

      await signOutSupabase()
      onSuccess()
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update password. Please try again.')
      setSubmitting(false)
    }
  }

  let submitLabel = 'Update Password'
  if (submitting) {
    submitLabel = 'Saving Password…'
  } else if (mode === 'invite') {
    submitLabel = 'Set Password & Continue'
  }

  return (
    <>
      <div className="login-header">
        <p className="eyebrow">{mode === 'invite' ? 'Account Setup' : 'Password Recovery'}</p>
        <h2>{mode === 'invite' ? 'Set Your Password' : 'Reset Password'}</h2>
        <p className="login-intro">
          {mode === 'invite'
            ? 'Welcome to CAMVIA! Choose a secure password to complete your account setup.'
            : 'Enter and confirm a new secure password for your CAMVIA account.'}
        </p>
      </div>

      {userEmail ? (
        <div className="verified-account-card">
          <KeyRound size={18} aria-hidden="true" />
          <span>Account: <strong>{userEmail}</strong></span>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="login-form">
        <label>
          <span>New Password</span>
          <div className="password-field login-input-field">
            <LockKeyhole aria-hidden="true" />
            <input
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              disabled={submitting}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter new password"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
              disabled={submitting}
              onClick={() => setShowPassword((current) => !current)}
            >
              {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </label>

        <label>
          <span>Confirm Password</span>
          <div className="password-field login-input-field">
            <LockKeyhole aria-hidden="true" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              disabled={submitting}
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              placeholder="Confirm new password"
            />
            <button
              type="button"
              className="password-toggle-btn"
              aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              aria-pressed={showConfirmPassword}
              disabled={submitting}
              onClick={() => setShowConfirmPassword((current) => !current)}
            >
              {showConfirmPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
            </button>
          </div>
        </label>

        <PasswordRequirementsList
          hasMinLength={hasMinLength}
          hasUppercase={hasUppercase}
          hasLowercase={hasLowercase}
          hasNumber={hasNumber}
          passwordsMatch={passwordsMatch}
        />

        {errorMessage ? (
          <div className="login-error-banner" role="alert">
            <AlertTriangle size={16} />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        <button
          type="submit"
          className="primary-button login-button"
          disabled={!isFormValid || submitting}
        >
          {submitLabel}
          <ArrowRight size={20} aria-hidden="true" />
        </button>
      </form>
    </>
  )
}

function SetPasswordPage({ mode }: Readonly<{ mode: 'invite' | 'reset' }>) {
  const navigate = useNavigate()
  const { status, setStatus, userEmail, errorMessage } = usePasswordSetupSession(mode)
  const { loginTheme, toggleLoginTheme } = useLoginTheme()

  let formContent: ReactNode
  if (status === 'checking') {
    formContent = (
      <div className="status-card checking">
        <PageLoadingState message="Verifying your security credentials…" compact />
      </div>
    )
  } else if (status === 'expired') {
    formContent = (
      <PasswordSetupExpiredView
        mode={mode}
        errorMessage={errorMessage}
        onNavigateLogin={() => void navigate('/login', { replace: true })}
      />
    )
  } else if (status === 'success') {
    formContent = (
      <PasswordSetupSuccessView
        onNavigateLogin={() => void navigate('/login', { state: { notice: 'Password saved successfully. Please sign in.' }, replace: true })}
      />
    )
  } else {
    formContent = (
      <PasswordSetupActiveForm
        mode={mode}
        userEmail={userEmail}
        onSuccess={() => setStatus('success')}
      />
    )
  }

  return (
    <div className={`login-page ${loginTheme === 'dark' ? 'dark-login' : 'light-login'}`} data-theme={loginTheme}>
      <div className="login-theme-toggle-row">
        <button
          type="button"
          className="login-theme-toggle-btn"
          onClick={toggleLoginTheme}
          aria-label={loginTheme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
        >
          {loginTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
        </button>
      </div>

      <div className="login-panel password-setup-panel">
        <div className="login-header-logo-row">
          <img
            className="login-logo"
            src={loginTheme === 'dark' ? camviaLogo : camviaLightLogo}
            alt="CAMVIA — AI Operating System for School Networks"
          />
        </div>

        {formContent}
      </div>
    </div>
  )
}

type PasswordResetFormProps = Readonly<{
  initialEmail: string
  onCancel: () => void
}>

function PasswordResetForm({ initialEmail, onCancel }: PasswordResetFormProps) {
  const [resetEmail, setResetEmail] = useState(initialEmail)
  const [resetSubmitting, setResetSubmitting] = useState(false)
  const [resetSuccess, setResetSuccess] = useState(false)
  const [resetError, setResetError] = useState('')

  const handleResetSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (resetSubmitting) return

    setResetSubmitting(true)
    setResetError('')
    setResetSuccess(false)

    try {
      const result = await resetPasswordForEmail(resetEmail)
      if (result.success) {
        setResetSuccess(true)
      } else {
        setResetError(result.error ?? 'Unable to send password reset email.')
      }
    } catch {
      setResetError('Unable to send password reset email. Please try again.')
    } finally {
      setResetSubmitting(false)
    }
  }

  if (resetSuccess) {
    return (
      <div className="status-card success">
        <div className="status-banner-success">
          <CheckCircle2 size={18} aria-hidden="true" />
          <span>Password reset link sent</span>
        </div>
        <h3>Check your inbox</h3>
        <p className="login-intro">
          If an account exists for <strong>{resetEmail}</strong>, instructions to reset your password have been sent. Please check your inbox and spam folder.
        </p>
        <button
          type="button"
          className="primary-button"
          onClick={() => {
            onCancel()
            setResetSuccess(false)
            setResetError('')
          }}
        >
          Return to Sign In
        </button>
      </div>
    )
  }

  return (
    <>
      <div className="login-header">
        <p className="eyebrow">Password recovery</p>
        <h2>Reset password</h2>
        <p className="login-intro">Enter your registered email address and we will send you a secure link to reset your password.</p>
      </div>

      <form onSubmit={handleResetSubmit} className="login-form" aria-busy={resetSubmitting}>
        <label>
          <span>Email</span>
          <div className="login-input-field">
            <Mail aria-hidden="true" />
            <input
              type="email"
              autoComplete="email"
              required
              disabled={resetSubmitting}
              value={resetEmail}
              onChange={(event) => setResetEmail(event.target.value)}
              placeholder="Enter email"
            />
          </div>
        </label>

        {resetError ? <p className="error-message" role="alert">{resetError}</p> : null}

        <button type="submit" className="primary-button" disabled={resetSubmitting}>
          {resetSubmitting ? 'Sending instructions…' : 'Send Reset Link'}
          <ArrowRight size={22} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="secondary-button"
          disabled={resetSubmitting}
          onClick={() => {
            onCancel()
            setResetError('')
          }}
        >
          Back to Sign In
        </button>
      </form>
    </>
  )
}

function LoginPage({ onLogin, loading, authError, parentOnly = false }: Readonly<{
  onLogin: (identifier: string, password: string, parent?: boolean) => Promise<{ role?: Role; student?: boolean; error?: string; lockWaitSeconds?: number }>
  loading: boolean
  authError: string
  parentOnly?: boolean
}>) {
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [lockSeconds, setLockSeconds] = useState<number>(() => getActiveLockout().waitSeconds)
  const [loginNotice] = useState<string>(() => {
    const state = location.state as { notice?: string } | null
    return state?.notice ?? ''
  })

  const isLocked = lockSeconds > 0

  // Synchronize active lockout countdown
  useEffect(() => {
    if (!isLocked) return

    const timer = window.setInterval(() => {
      setLockSeconds((prev) => {
        if (prev <= 1) {
          setError('')
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => window.clearInterval(timer)
  }, [isLocked])

  const [forgotPasswordMode, setForgotPasswordMode] = useState(false)
  const { loginTheme, toggleLoginTheme } = useLoginTheme()

  const handleSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting || loading || lockSeconds > 0) return

    setSubmitting(true)
    setError('')
    try {
      const result = await onLogin(identifier, password, parentOnly)
      setPassword('')
      if (result.student) {
        void navigate(parentOnly ? '/parent-portal' : '/student-portal')
        return
      }
      if (result.role) {
        void navigate(defaultDashboardForRole(result.role))
        return
      }
      if (result.lockWaitSeconds && result.lockWaitSeconds > 0) {
        setLockSeconds(result.lockWaitSeconds)
      }
      setError(result.error ?? 'Unable to sign in.')
    } catch {
      setError('Unable to sign in. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  let submitButtonText = 'Sign In'
  if (loading) {
    submitButtonText = 'Checking session…'
  } else if (submitting) {
    submitButtonText = 'Signing in…'
  } else if (lockSeconds > 0) {
    submitButtonText = `Locked (${formatMMSS(lockSeconds)})`
  }

  const renderLoginFeedback = () => {
    if (lockSeconds > 0) {
      return (
        <div className="error-message lock-message" role="alert">
          <div className="lock-message-header">
            <LockKeyhole size={14} aria-hidden="true" />
            <span>Too many unsuccessful login attempts.</span>
          </div>
          <p className="lock-countdown">
            Please try again in <strong>{formatMMSS(lockSeconds)}</strong>
          </p>
        </div>
      )
    }
    const displayError = error || authError
    if (displayError) {
      return <p className="error-message" role="alert">{displayError}</p>
    }
    return null
  }

  return (
    <div className="login-page" data-theme={loginTheme}>
      <div className="login-panel">
        <div className="login-brand-panel">
          <img className="login-logo" src={loginTheme === 'dark' ? camviaLogo : camviaLightLogo} alt="CAMVIA — Smarter Schools. Brighter Futures." />
          <p className="login-brand-eyebrow">AI-powered school management</p>
          <h1 className="login-headline">See More.<br />Understand Better.<br /><span>Act Sooner.</span></h1>
          <p className="login-description">CAMVIA brings intelligence to school management with AI-powered insights, helping schools operate smarter and create brighter futures for every learner.</p>
          <div className="login-benefits">
            <div><span className="login-benefit-icon"><Eye aria-hidden="true" /></span><p><strong>See.</strong><small>Real-time insights</small></p></div>
            <div><span className="login-benefit-icon"><Lightbulb aria-hidden="true" /></span><p><strong>Understand.</strong><small>Smarter decisions</small></p></div>
            <div><span className="login-benefit-icon"><ChartNoAxesColumnIncreasing aria-hidden="true" /></span><p><strong>Act.</strong><small>Better outcomes</small></p></div>
          </div>
          <div className="login-campus" aria-hidden="true" />
        </div>

        <div className="login-form-panel">
          <button
            type="button"
            className="login-theme-toggle"
            onClick={toggleLoginTheme}
            aria-label={`Switch to ${loginTheme === 'light' ? 'dark' : 'light'} mode`}
          >
            {loginTheme === 'light' ? <Moon size={17} aria-hidden="true" /> : <Sun size={17} aria-hidden="true" />}
            {loginTheme === 'light' ? 'Dark mode' : 'Light mode'}
          </button>

          {loginNotice ? (
            <output className="status-banner-success">
              <CheckCircle2 size={18} />
              <span>{loginNotice}</span>
            </output>
          ) : null}

          {forgotPasswordMode ? (
            <PasswordResetForm
              initialEmail={identifier.includes('@') ? identifier : ''}
              onCancel={() => setForgotPasswordMode(false)}
            />
          ) : (
            <>
              <div className="login-header">
                <p className="eyebrow">Secure login</p>
                <h2>{parentOnly ? 'Parent sign in' : 'Welcome back'}</h2>
                <p className="login-intro">{parentOnly ? "Use your student’s ID and student account password to view their school updates." : "Sign in to your CAMVIA account and continue building brighter futures."}</p>
              </div>

              <form onSubmit={handleSubmit} className="login-form" aria-busy={loading || submitting}>
                <label>
                  <span>{parentOnly ? 'Student ID' : 'Email or student sign-in ID'}</span>
                  <div className="login-input-field">
                    <Mail aria-hidden="true" />
                    <input
                      type="text"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoComplete="username"
                      required
                      disabled={loading || submitting}
                      value={identifier}
                      onChange={(event) => setIdentifier(event.target.value)}
                      placeholder={parentOnly ? 'Enter student ID' : 'Enter email or student sign-in ID'}
                    />
                  </div>
                </label>

                <label>
                  <span>Password</span>
                  <div className="password-field login-input-field">
                    <LockKeyhole aria-hidden="true" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      disabled={loading || submitting || lockSeconds > 0}
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter password"
                    />
                    <button
                      type="button"
                      className="password-toggle-btn"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      disabled={loading || submitting || lockSeconds > 0}
                      onClick={() => setShowPassword((current) => !current)}
                    >
                      {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                </label>

                {renderLoginFeedback()}

                <button type="submit" className="primary-button" disabled={loading || submitting || lockSeconds > 0}>
                  <span>{submitButtonText}</span>
                  {lockSeconds <= 0 && <ArrowRight size={20} aria-hidden="true" />}
                </button>

                {!parentOnly && <button
                  type="button"
                  className="forgot-password-link"
                  disabled={loading || submitting}
                  onClick={() => {
                    setForgotPasswordMode(true)
                  }}
                >
                  Forgot password?
                </button>}
              </form>
              <button type="button" className="forgot-password-link" onClick={() => void navigate(parentOnly ? '/login' : '/parent-login')}>{parentOnly ? 'Staff or student sign in' : 'Parent portal'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function getPageTitle(pathname: string): string {
  if (pathname.startsWith('/students/')) return 'Student 360'
  if (pathname.startsWith('/attendance/take/')) return 'Attendance'
  if (pathname.startsWith('/fees/')) return 'Fees & Collections'
  return routeTitles[pathname] ?? 'Dashboard'
}

function getAppNav(role: Role): NavItem[] {
  return [...new Map(navByRole[role].map((item) => [item.path, item])).values()]
}

const sidebarSections = [
  { label: 'Overview', paths: ['/dashboard', '/finance/dashboard', '/teacher/dashboard'] },
  { label: 'People', paths: ['/students', '/student-accounts', '/teachers', '/users', '/my-classes', '/my-id-card'] },
  { label: 'Academics', paths: ['/timetable', '/attendance', '/staff-attendance', '/homework', '/assessments'] },
  { label: 'Finance', paths: ['/fees'] },
  { label: 'Communication', paths: ['/communication', '/notices', '/alerts', '/approvals'] },
  { label: 'Insights', paths: ['/reports', '/ask-edu'] },
  { label: 'School settings', paths: ['/school-setup', '/administration', '/trash'] },
] as const

function getGlobalSearchResults(
  query: string,
  user: SessionUser,
  students: Student[],
  profiles: SchoolUser[],
  profilesLoading: boolean,
  nav: NavItem[],
): GlobalSearchResult[] {
  if (!query) return []
  const q = query.trim().toLocaleLowerCase()
  if (!q) return []

  const matchingStudents: GlobalSearchResult[] = students
    .map((student) => ({
      id: `student-${student.id}`,
      title: `${student.firstName} ${student.lastName}`,
      subtitle: `${student.studentId} · ${student.className} ${student.section}`,
      category: 'Student' as const,
      path: `/students/${encodeURIComponent(student.id)}`,
    }))

  const matchingStaff: GlobalSearchResult[] = user.role === 'admin' && !profilesLoading
    ? profiles
      .filter((profile) => `${profile.name} ${profile.email}`.toLocaleLowerCase().includes(q))
      .slice(0, 4)
      .map((profile) => ({
        id: `staff-${profile.id}`,
        title: profile.name,
        subtitle: `${roleLabels[profile.role]} · ${profile.email}`,
        category: 'Staff' as const,
        path: `/users?search=${encodeURIComponent(q)}`,
      }))
    : []

  const matchingPages: GlobalSearchResult[] = nav
    .filter((item) => item.label.toLocaleLowerCase().includes(q))
    .slice(0, 4)
    .map((item) => ({
      id: `page-${item.path}`,
      title: item.label,
      subtitle: 'Open page',
      category: 'Page' as const,
      path: item.path,
    }))

  return [...matchingStudents, ...matchingStaff, ...matchingPages].slice(0, 8)
}

function useAIBuddyLoader(user: SessionUser | null, pathname: string): boolean {
  const [buddyReady, setBuddyReady] = useState(false)

  useEffect(() => {
    if (!buddyEnabled || !user || pathname.startsWith('/statements/')) return
    let cancelled = false
    const activate = () => {
      if (!cancelled) setBuddyReady(true)
    }
    const win = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(activate, { timeout: 1500 })
      return () => {
        cancelled = true
        win.cancelIdleCallback?.(idleId)
      }
    }
    const timerId = window.setTimeout(activate, 1200)
    return () => {
      cancelled = true
      window.clearTimeout(timerId)
    }
  }, [pathname, user])

  return buddyReady
}

function getUserInitials(name: string): string {
  return name
    .split(' ')
    .map((namePart) => namePart[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
}

type AppSidebarProps = Readonly<{
  user: SessionUser
  sidebarOpen: boolean
  setSidebarOpen: (open: boolean) => void
  nav: Array<{ path: string; label: string; icon: LucideIcon }>
  locationPathname: string
  onLogout: () => void
  attendanceNavigationGuard: { shouldBlock: (destination: string, onDiscard?: () => void) => boolean }
  navigate: (path: string) => void
}>

function AppSidebar({
  user,
  sidebarOpen,
  setSidebarOpen,
  nav,
  locationPathname,
  onLogout,
  attendanceNavigationGuard,
  navigate,
}: AppSidebarProps) {
  const initials = getUserInitials(user.name)
  const groupedNav: Array<{ label: string; items: NavItem[] }> = sidebarSections.map((section) => ({
    label: section.label,
    items: section.paths.flatMap((path) => nav.filter((item) => item.path === path)),
  })).filter((section) => section.items.length > 0)
  const ungroupedNav = nav.filter((item) => !sidebarSections.some((section) => section.paths.some((path) => path === item.path)))
  if (ungroupedNav.length) groupedNav.push({ label: 'More', items: ungroupedNav })


  return (
    <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
      <div className="sidebar-brand">
        <div className="sidebar-brand-row">
          <img className="sidebar-logo" src={camviaLogo} alt="CAMVIA" width={580} height={290} />
          <button
            type="button"
            className="icon-button sidebar-close-btn"
            aria-label="Close sidebar"
            onClick={() => setSidebarOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <span className="sidebar-subtitle">School Management System</span>
      </div>

      <nav className="sidebar-nav" aria-label="Primary navigation">
        {groupedNav.map((group) => <div className="sidebar-nav-group" key={group.label}>
          <span className="sidebar-nav-heading">{group.label}</span>
          {group.items.map((item) => {
          const Icon = item.icon
          const label = (user.role === 'admin' || user.role === 'principal') && item.label === 'Parent Communication'
            ? 'Communication'
            : item.label
          const isActive = locationPathname === item.path ||
            (item.path === '/students' && locationPathname.startsWith('/students/')) ||
            (item.path === '/attendance' && locationPathname.startsWith('/attendance/take/'))

          return (
            <button
              key={item.path}
              type="button"
              className={`nav-item ${isActive ? 'active' : ''}`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                if (attendanceNavigationGuard.shouldBlock(item.path)) return
                navigate(item.path)
                setSidebarOpen(false)
              }}
            >
              <span className="nav-icon-wrap"><Icon size={18} /></span>
              <span>{label}</span>
              {isActive ? <span className="nav-active-indicator" aria-hidden="true" /> : null}
            </button>
          )
          })}
        </div>)}
      </nav>

      <div className="sidebar-campus-selector" aria-label={`Selected campus: ${user.campusName}`}>
        <Building2 size={20} aria-hidden="true" />
        <span>{user.campusName}</span>
      </div>

      <div className="sidebar-footer">
        <div className="sidebar-profile-card">
          <div className="sidebar-profile-avatar">{initials}</div>
          <div className="sidebar-profile-meta">
            <span className="sidebar-profile-name">{user.name}</span>
            <span className="sidebar-profile-role">{roleLabels[user.role]}</span>
          </div>
        </div>

        <button
          type="button"
          className="nav-item profile-item"
          onClick={() => {
            const destination = defaultDashboardForRole(user.role)
            if (attendanceNavigationGuard.shouldBlock(destination)) return
            navigate(destination)
            setSidebarOpen(false)
          }}
        >
          <span className="nav-icon-wrap"><UserCog size={18} /></span>
          <span>Profile</span>
        </button>

        <button
          type="button"
          className="nav-item danger-item"
          onClick={() => {
            setSidebarOpen(false)
            if (attendanceNavigationGuard.shouldBlock('/login', onLogout)) return
            onLogout()
          }}
        >
          <span className="nav-icon-wrap"><LogOut size={18} /></span>
          <span>Logout</span>
        </button>
      </div>
    </aside>
  )
}

type AppGlobalSearchProps = Readonly<{
  user: SessionUser
  profiles: SchoolUser[]
  profilesLoading: boolean
  nav: Array<{ path: string; label: string; icon: LucideIcon }>
  attendanceNavigationGuard: { shouldBlock: (destination: string, onDiscard?: () => void) => boolean }
  navigate: (path: string) => void
  searchMobileOpen: boolean
  setSearchMobileOpen: React.Dispatch<React.SetStateAction<boolean>>
  searchContainerRef: React.RefObject<HTMLDivElement | null>
}>

function AppGlobalSearch({
  user,
  profiles,
  profilesLoading,
  nav,
  attendanceNavigationGuard,
  navigate,
  searchMobileOpen,
  setSearchMobileOpen,
  searchContainerRef,
}: AppGlobalSearchProps) {
  const [searchQuery, setSearchQuery] = useState('')
  const [searchFocused, setSearchFocused] = useState(false)
  const [selectedSearchResult, setSelectedSearchResult] = useState(0)
  const searchInputRef = useRef<HTMLInputElement>(null)

  const [studentSearch, setStudentSearch] = useState<{ scope: string; students: Student[] }>({ scope: '', students: [] })
  const organizationId = user?.organizationId
  const schoolId = user?.schoolId
  const authUserId = user?.authUserId
  const studentQuery = searchQuery.trim().slice(0, 120)
  const searchScope = JSON.stringify([authUserId, organizationId, schoolId, studentQuery])
  const searchResults = getGlobalSearchResults(
    searchQuery, user, studentSearch.scope === searchScope ? studentSearch.students : [], profiles, profilesLoading, nav,
  )

  useEffect(() => {
    if (!organizationId || !schoolId || !studentQuery) return
    let active = true
    const timeout = window.setTimeout(() => {
      void fetchStudentRosterPage({ organizationId, schoolId }, { search: studentQuery, pageSize: 6 })
        .then(({ students }) => {
          if (active) {
            setStudentSearch({ scope: searchScope, students })
            setSelectedSearchResult(0)
          }
        })
        .catch(() => {
          if (active) setStudentSearch({ scope: searchScope, students: [] })
        })
    }, 250)
    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [organizationId, schoolId, studentQuery, searchScope])

  useEffect(() => {
    if (!searchMobileOpen) return
    searchInputRef.current?.focus()
  }, [searchMobileOpen])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
        setSearchFocused(true)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  const openSearchResult = (result: GlobalSearchResult) => {
    if (attendanceNavigationGuard.shouldBlock(result.path)) return
    navigate(result.path)
    setSearchQuery('')
    setSearchFocused(false)
    setSearchMobileOpen(false)
    setSelectedSearchResult(0)
  }

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && searchResults.length > 0) {
      event.preventDefault()
      setSelectedSearchResult((index) => Math.min(index + 1, searchResults.length - 1))
    } else if (event.key === 'ArrowUp' && searchResults.length > 0) {
      event.preventDefault()
      setSelectedSearchResult((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && searchResults[selectedSearchResult]) {
      event.preventDefault()
      openSearchResult(searchResults[selectedSearchResult])
    } else if (event.key === 'Escape') {
      setSearchFocused(false)
      setSearchMobileOpen(false)
    }
  }

  return (
    <div className={`global-search ${searchMobileOpen ? 'mobile-search-open' : ''}`} ref={searchContainerRef}>
      <button
        type="button"
        className="icon-button mobile-search-toggle"
        aria-label={searchMobileOpen ? 'Close search' : 'Open search'}
        aria-expanded={searchMobileOpen}
        onClick={() => setSearchMobileOpen((open) => !open)}
      >
        {searchMobileOpen ? <X size={18} /> : <Search size={18} />}
      </button>
      <div className={`search-box ${searchMobileOpen ? 'is-open' : ''}`}>
        <Search size={15} aria-hidden="true" />
        <input
          ref={searchInputRef}
          type="search"
          placeholder="Search students, staff, or pages..."
          aria-label="Search students, staff, or pages"
          aria-autocomplete="list"
          aria-controls="global-search-results"
          aria-expanded={Boolean(searchFocused && searchQuery.trim())}
          role="combobox"
          value={searchQuery}
          onFocus={() => setSearchFocused(true)}
          onChange={(event) => {
            setSearchQuery(event.target.value)
            setSelectedSearchResult(0)
            setSearchFocused(true)
          }}
          onKeyDown={handleInputKeyDown}
        />
        <kbd className="search-shortcut" aria-hidden="true">⌘K</kbd>
        {searchFocused && searchQuery.trim() ? (
          <div className="global-search-results" id="global-search-results" role="listbox" aria-label="Search results">
            {searchResults.length > 0 ? searchResults.map((result, index) => (
              <button
                key={result.id}
                type="button"
                className={`global-search-result ${index === selectedSearchResult ? 'selected' : ''}`}
                role="option"
                aria-selected={index === selectedSearchResult}
                onMouseEnter={() => setSelectedSearchResult(index)}
                onClick={() => openSearchResult(result)}
              >
                <span className="global-search-result-copy">
                  <strong>{result.title}</strong>
                  <small>{result.subtitle}</small>
                </span>
                <span className="global-search-category">{result.category}</span>
              </button>
            )) : (
              <p className="global-search-empty">No matching students, staff, or pages found.</p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}

type AppNotificationsMenuProps = Readonly<{
  activeAlerts: AlertItem[]
  notificationsOpen: boolean
  setNotificationsOpen: React.Dispatch<React.SetStateAction<boolean>>
  notificationMenuRef: React.RefObject<HTMLDivElement | null>
  user: SessionUser
  navigate: (path: string) => void
}>

function AppNotificationsMenu({
  activeAlerts,
  notificationsOpen,
  setNotificationsOpen,
  notificationMenuRef,
  user,
  navigate,
}: AppNotificationsMenuProps) {
  const activeAlertCount = activeAlerts.length

  const handleAlertNavigate = (alert: AlertItem) => {
    setNotificationsOpen(false)
    if (alert.sourceType === 'COMMUNICATION') {
      navigate(user.role === 'admin' || user.role === 'principal' ? '/approvals' : '/communication')
    } else if (alert.studentId) {
      navigate(`/students/${encodeURIComponent(alert.studentId)}`)
    } else if (alert.classId) {
      navigate(`/attendance/take/${encodeURIComponent(alert.classId)}`)
    } else {
      navigate('/alerts')
    }
  }

  return (
    <div className="notification-panel-wrap" ref={notificationMenuRef}>
      <button
        type="button"
        className={`icon-button notification-btn ${notificationsOpen ? 'is-active' : ''}`}
        aria-label="Notifications"
        aria-expanded={notificationsOpen}
        onClick={() => setNotificationsOpen((open) => !open)}
      >
        <Bell size={18} />
        {activeAlertCount > 0 ? <span className="notification-dot" /> : null}
      </button>

      {notificationsOpen ? (
        <section className="notifications-flyout" aria-label="Notifications flyout">
          <div className="notifications-flyout-header">
            <div className="notifications-flyout-title">
              <strong>Notifications</strong>
              {activeAlertCount > 0 ? (
                <span className="notifications-badge">{activeAlertCount} active</span>
              ) : null}
            </div>
            {activeAlertCount > 0 ? (
              <button
                type="button"
                className="notifications-action-btn"
                onClick={() => {
                  setNotificationsOpen(false)
                  navigate('/alerts')
                }}
              >
                View all
              </button>
            ) : null}
          </div>

          <div className="notifications-flyout-body">
            {activeAlerts.length === 0 ? (
              <div className="notifications-empty">
                <div className="notifications-empty-icon">
                  <Bell size={20} />
                </div>
                <p className="notifications-empty-title">All caught up</p>
                <p className="notifications-empty-desc">No active notifications or alerts at this time.</p>
              </div>
            ) : (
              activeAlerts.slice(0, 6).map((alert) => (
                <button
                  key={alert.id}
                  type="button"
                  className="notification-item"
                  onClick={() => handleAlertNavigate(alert)}
                >
                  <div className="notification-item-icon">
                    <span className={`notification-item-dot priority-${alert.priority.toLowerCase()}`} />
                  </div>
                  <div className="notification-item-content">
                    <div className="notification-item-head">
                      <span className="notification-item-title">{alert.title}</span>
                      <span className={`notification-pill priority-${alert.priority.toLowerCase()}`}>
                        {alert.priority}
                      </span>
                    </div>
                    <p className="notification-item-detail">{alert.detail}</p>
                    <span className="notification-item-time">
                      {formatInSchoolTimezone(new Date(alert.createdAt), user.schoolTimezone, 'en-PK', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </button>
              ))
            )}
          </div>

          <div className="notifications-flyout-footer">
            <button
              type="button"
              className="notifications-footer-btn"
              onClick={() => {
                setNotificationsOpen(false)
                navigate('/alerts')
              }}
            >
              <span>Open Alerts Dashboard</span>
              <ArrowRight size={14} />
            </button>
          </div>
        </section>
      ) : null}
    </div>
  )
}

type AppProfileMenuProps = Readonly<{
  user: SessionUser
  initials: string
  profileOpen: boolean
  setProfileOpen: React.Dispatch<React.SetStateAction<boolean>>
  profileMenuRef: React.RefObject<HTMLDivElement | null>
  attendanceNavigationGuard: { shouldBlock: (destination: string, onDiscard?: () => void) => boolean }
  navigate: (path: string) => void
  onLogout: () => void
  onRestartTour: (role: Role) => void
}>

function AppProfileMenu({
  user,
  initials,
  profileOpen,
  setProfileOpen,
  profileMenuRef,
  attendanceNavigationGuard,
  navigate,
  onLogout,
  onRestartTour,
}: AppProfileMenuProps) {
  return (
    <div ref={profileMenuRef} className="profile-panel">
      <button
        type="button"
        className="profile-trigger"
        aria-label="User profile menu"
        aria-expanded={profileOpen}
        onClick={() => setProfileOpen((value) => !value)}
        style={{ display: 'flex', alignItems: 'center', gap: '9px', background: 'transparent', border: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', width: '100%' }}
      >
        <div className="profile-avatar">{initials}</div>
        <div className="profile-details">
          <strong>{user.name}</strong>
          <span>{roleLabels[user.role]}</span>
        </div>
        <ChevronDown size={14} aria-hidden="true" style={{ marginLeft: 'auto' }} />
      </button>

      {profileOpen ? (
        <div className="profile-menu" role="menu">
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              const target = defaultDashboardForRole(user.role)
              setProfileOpen(false)
              if (attendanceNavigationGuard.shouldBlock(target)) return
              navigate(target)
            }}
          >
            My Profile
          </button>
          <button type="button" role="menuitem" onClick={() => { setProfileOpen(false); onRestartTour(user.role) }}>Restart Tour</button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setProfileOpen(false)
              if (attendanceNavigationGuard.shouldBlock('/login', onLogout)) return
              onLogout()
            }}
          >
            Logout
          </button>
        </div>
      ) : null}
    </div>
  )
}

type AppTopBarProps = Readonly<{
  user: SessionUser
  pageTitle: string
  sidebarOpen: boolean
  setSidebarOpen: React.Dispatch<React.SetStateAction<boolean>>
  activeAlerts: AlertItem[]
  profiles: SchoolUser[]
  profilesLoading: boolean
  nav: Array<{ path: string; label: string; icon: LucideIcon }>
  onLogout: () => void
  onRestartTour: (role: Role) => void
  attendanceNavigationGuard: { shouldBlock: (destination: string, onDiscard?: () => void) => boolean }
}>

function AppTopBar({
  user,
  pageTitle,
  sidebarOpen,
  setSidebarOpen,
  activeAlerts,
  profiles,
  profilesLoading,
  nav,
  onLogout,
  onRestartTour,
  attendanceNavigationGuard,
}: AppTopBarProps) {
  const navigate = useNavigate()
  const [profileOpen, setProfileOpen] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [searchMobileOpen, setSearchMobileOpen] = useState(false)

  const searchContainerRef = useRef<HTMLDivElement>(null)
  const notificationMenuRef = useRef<HTMLDivElement>(null)
  const profileMenuRef = useRef<HTMLDivElement>(null)
  const initials = getUserInitials(user.name)

  useEffect(() => {
    const handleOutsideClick = (event: PointerEvent) => {
      const target = event.target
      if (
        target instanceof Node &&
        !searchContainerRef.current?.contains(target) &&
        !(target instanceof Element && target.closest('.mobile-campus-search'))
      ) {
        setSearchMobileOpen(false)
      }
      if (
        target instanceof Node &&
        !notificationMenuRef.current?.contains(target)
      ) {
        setNotificationsOpen(false)
      }
      if (
        target instanceof Node &&
        !profileMenuRef.current?.contains(target)
      ) {
        setProfileOpen(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    return () => document.removeEventListener('pointerdown', handleOutsideClick)
  }, [])

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <button
            type="button"
            className="icon-button mobile-menu-btn"
            aria-label={sidebarOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((value) => !value)}
          >
            <Menu size={20} />
          </button>
          <span className="topbar-page-label">{pageTitle}</span>
          <span className="topbar-crumb-sep" aria-hidden="true">/</span>
          <span className="topbar-school-name">{user.schoolName}</span>
        </div>

        <div className="topbar-actions">
          <AppGlobalSearch
            user={user}

            profiles={profiles}
            profilesLoading={profilesLoading}
            nav={nav}
            attendanceNavigationGuard={attendanceNavigationGuard}
            navigate={(dest) => void navigate(dest)}
            searchMobileOpen={searchMobileOpen}
            setSearchMobileOpen={setSearchMobileOpen}
            searchContainerRef={searchContainerRef}
          />

          <AppNotificationsMenu
            activeAlerts={activeAlerts}
            notificationsOpen={notificationsOpen}
            setNotificationsOpen={setNotificationsOpen}
            notificationMenuRef={notificationMenuRef}
            user={user}
            navigate={(dest) => void navigate(dest)}
          />

          <AppProfileMenu
            user={user}
            initials={initials}
            profileOpen={profileOpen}
            setProfileOpen={setProfileOpen}
            profileMenuRef={profileMenuRef}
            attendanceNavigationGuard={attendanceNavigationGuard}
            navigate={(dest) => void navigate(dest)}
            onLogout={onLogout}
            onRestartTour={onRestartTour}
          />
        </div>
      </header>
      <div className="mobile-campus-strip">
        <div className="campus-selector-pill mobile-campus-pill" title="Selected campus">
          <Building2 size={13} />
          <span className="campus-pill-name">{user.campusName}</span>
          <span className="campus-pill-sep" aria-hidden="true">/</span>
          <span className="campus-pill-school">{user.schoolName}</span>
          <ChevronDown size={13} className="selector-chevron" />
        </div>
        <button
          type="button"
          className="icon-button mobile-campus-search"
          aria-label={searchMobileOpen ? 'Close search' : 'Open search'}
          aria-expanded={searchMobileOpen}
          onClick={() => setSearchMobileOpen((open) => !open)}
        >
          {searchMobileOpen ? <X size={18} /> : <Search size={18} />}
        </button>
      </div>
    </>
  )
}

function AppShell({
  user,
  profiles,
  profilesLoading,
  alerts = [],
  alertsLoading: _alertsLoading = false,
  onLogout,
  tourOpen,
  activeTourRole,
  onCloseTour,
  onCompleteTour,
  onRestartTour,
}: Readonly<{
  user: SessionUser | null
  profiles: SchoolUser[]
  profilesLoading: boolean
  alerts?: AlertItem[]
  alertsLoading?: boolean
  onLogout: () => void
  tourOpen: boolean
  activeTourRole: Role | null
  onCloseTour: () => void
  onCompleteTour: (role: Role) => void
  onRestartTour: (role: Role) => void
}>) {
  const location = useLocation()
  const navigate = useNavigate()
  const attendanceNavigationGuardRef = useRef<AttendanceNavigationGuard | null>(null)
  const attendanceNavigationGuard = useMemo(() => ({
    registerGuard: (guard: AttendanceNavigationGuard | null) => {
      attendanceNavigationGuardRef.current = guard
      return () => {
        if (attendanceNavigationGuardRef.current === guard) {
          attendanceNavigationGuardRef.current = null
        }
      }
    },
    shouldBlock: (destination: string, onDiscard?: () => void) =>
      attendanceNavigationGuardRef.current?.(destination, onDiscard) ?? false,
  }), [])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const buddyReady = useAIBuddyLoader(user, location.pathname)

  const activeAlerts = useMemo(
    () => alerts.filter((alert) => alert.status !== 'RESOLVED'),
    [alerts],
  )
  const pageTitle = getPageTitle(location.pathname)

  useEffect(() => {
    if (user) document.title = `${pageTitle} | CAMVIA`
  }, [pageTitle, user])

  const [prevPath, setPrevPath] = useState(location.pathname)
  if (prevPath !== location.pathname) {
    setPrevPath(location.pathname)
    setSidebarOpen(false)
  }

  if (!user) {
    return null
  }

  const nav = getAppNav(user.role)

  return (
    <AttendanceNavigationGuardContext.Provider value={attendanceNavigationGuard}>
      <div className={`app-shell ${user.role === 'admin' || user.role === 'principal' ? 'executive-shell' : ''}`}>
        <AppSidebar
          user={user}
          sidebarOpen={sidebarOpen}
          setSidebarOpen={setSidebarOpen}
          nav={nav}
          locationPathname={location.pathname}
          onLogout={onLogout}
          attendanceNavigationGuard={attendanceNavigationGuard}
          navigate={(dest) => void navigate(dest)}
        />

        {sidebarOpen ? (
          <div
            className="sidebar-backdrop"
            aria-hidden="true"
            onClick={() => setSidebarOpen(false)}
          />
        ) : null}

        <div className="content-shell">
          <AppTopBar
            user={user}
            pageTitle={pageTitle}
            sidebarOpen={sidebarOpen}
            setSidebarOpen={setSidebarOpen}
            activeAlerts={activeAlerts}
            profiles={profiles}
            profilesLoading={profilesLoading}
            nav={nav}
            onLogout={onLogout}
            onRestartTour={onRestartTour}
            attendanceNavigationGuard={attendanceNavigationGuard}
          />



          {activeTourRole && tourOpen ? (
            <WalkthroughModal
              steps={walkthroughStepsByRole[activeTourRole]}
              onClose={() => {
                onCompleteTour(activeTourRole)
                onCloseTour()
              }}
              onComplete={() => onCompleteTour(activeTourRole)}
            />
          ) : null}

          <main className="page-content">
            <Suspense fallback={<PageLoadingState message="Loading page…" compact />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        {buddyReady && !location.pathname.startsWith('/statements/') ? (
          <Suspense fallback={null}>
            <AIBuddy />
          </Suspense>
        ) : null}
      </div>
    </AttendanceNavigationGuardContext.Provider>
  )
}

function WalkthroughModal({ steps, onClose, onComplete }: Readonly<{ steps: ReadonlyArray<{ title: string; text: string }>; onClose: () => void; onComplete: () => void }>) {
  const [stepIndex, setStepIndex] = useState(0)
  const currentStep = steps[stepIndex]

  if (!currentStep) {
    return null
  }

  const isLastStep = stepIndex === steps.length - 1

  return (
    <section className="tour-backdrop" aria-label="Quick tour">
      <div className="tour-dialog">
        <div className="tour-header">
          <span className="tour-badge">Quick tour</span>
          <button type="button" className="text-button" onClick={onClose}>Skip</button>
        </div>
        <h3>{currentStep.title}</h3>
        <p>{currentStep.text}</p>
        <div className="tour-progress">
          {steps.map((step, index) => (
            <span key={step.title} className={index === stepIndex ? 'active' : ''} />
          ))}
        </div>
        <div className="tour-actions">
          <button type="button" className="secondary-button small-button" onClick={() => setStepIndex((value) => Math.max(0, value - 1))} disabled={stepIndex === 0}>
            Back
          </button>
          {isLastStep ? (
            <button type="button" className="primary-button small-button" onClick={onComplete}>Finish</button>
          ) : (
            <button type="button" className="primary-button small-button" onClick={() => setStepIndex((value) => value + 1)}>Next</button>
          )}
        </div>
      </div>
    </section>
  )
}

function DashboardPage({ user, students, studentsLoading, attendance, attendanceLoading, attendanceError, onRetry, fees, feesLoading, feesError, onRetryFees, communication, alerts, alertsLoading, alertsError, onRetryAlerts, profiles, profilesLoading, profilesError, academicYear }: Readonly<{
  user: SessionUser | null
  students: Student[]
  studentsLoading: boolean
  attendance: AttendanceState
  attendanceLoading: boolean
  attendanceError: string
  onRetry: () => void
  fees: FeeState
  feesLoading: boolean
  feesError: string
  onRetryFees: () => void
  communication: CommunicationState
  alerts: AlertItem[]
  alertsLoading: boolean
  alertsError: string
  onRetryAlerts: () => void
  profiles: SchoolUser[]
  profilesLoading: boolean
  profilesError: string
  academicYear: string | null
}>) {
  const [studentSummaryResult, setStudentSummaryResult] = useState<{
    scopeKey: string
    summary: DashboardStudentSummary
  } | null>(null)
  const [studentSummaryFailure, setStudentSummaryFailure] = useState<{
    scopeKey: string
    message: string
  } | null>(null)
  const [studentSummaryRetry, setStudentSummaryRetry] = useState(0)
  const [attendanceSummaryResult, setAttendanceSummaryResult] = useState<{
    scopeKey: string
    summary: DashboardAttendanceSummary
  } | null>(null)
  const [attendanceSummaryFailure, setAttendanceSummaryFailure] = useState<{
    scopeKey: string
    message: string
  } | null>(null)
  const [attendanceSummaryRetry, setAttendanceSummaryRetry] = useState(0)
  const summaryScopeKey = user
    ? `${user.authUserId}:${user.role}:${user.organizationId ?? ''}:${user.schoolId ?? ''}:${user.campusId ?? ''}`
    : ''
  const requiresStudentSummary = Boolean(user && user.role !== 'finance')
  const requiresAttendanceSummary = Boolean(user && user.role !== 'finance')
  const studentSummary = studentSummaryResult?.scopeKey === summaryScopeKey
    ? studentSummaryResult.summary
    : null
  const dashboardAttendanceSummary = attendanceSummaryResult?.scopeKey === summaryScopeKey
    ? attendanceSummaryResult.summary
    : null
  const studentSummaryError = studentSummaryFailure?.scopeKey === summaryScopeKey
    ? studentSummaryFailure.message
    : ''
  const attendanceSummaryError = attendanceSummaryFailure?.scopeKey === summaryScopeKey
    ? attendanceSummaryFailure.message
    : ''
  const studentSummaryLoading = requiresStudentSummary && !studentSummary && !studentSummaryError
  const attendanceSummaryLoading = requiresAttendanceSummary && !dashboardAttendanceSummary && !attendanceSummaryError

  useEffect(() => {
    let active = true
    if (!summaryScopeKey || !requiresStudentSummary) return () => {
      active = false
    }

    void fetchDashboardStudentSummary()
      .then((summary) => {
        if (active) setStudentSummaryResult({ scopeKey: summaryScopeKey, summary })
      })
      .catch((error: unknown) => {
        if (active) {
          setStudentSummaryFailure({
            scopeKey: summaryScopeKey,
            message: error instanceof Error
              ? error.message
              : 'Authorized dashboard student statistics could not be loaded.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [summaryScopeKey, requiresStudentSummary, studentSummaryRetry])

  useEffect(() => {
    let active = true
    if (!summaryScopeKey || !requiresAttendanceSummary) return () => {
      active = false
    }

    void fetchDashboardAttendanceSummary()
      .then((summary) => {
        if (active) setAttendanceSummaryResult({ scopeKey: summaryScopeKey, summary })
      })
      .catch((error: unknown) => {
        if (active) {
          setAttendanceSummaryFailure({
            scopeKey: summaryScopeKey,
            message: error instanceof Error
              ? error.message
              : 'Authorized dashboard attendance statistics could not be loaded.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [summaryScopeKey, requiresAttendanceSummary, attendanceSummaryRetry])

  if (!user) {
    return null
  }

  if (requiresStudentSummary && studentSummaryError) {
    return (
      <DashboardErrorState
        message={studentSummaryError}
        onRetry={() => {
          setStudentSummaryFailure(null)
          setStudentSummaryRetry((attempt) => attempt + 1)
        }}
      />
    )
  }

  if (requiresAttendanceSummary && attendanceSummaryError) {
    return (
      <DashboardErrorState
        message={attendanceSummaryError}
        onRetry={() => {
          setAttendanceSummaryFailure(null)
          setAttendanceSummaryRetry((attempt) => attempt + 1)
        }}
      />
    )
  }

  if (
    studentSummaryLoading ||
    attendanceSummaryLoading ||
    (requiresStudentSummary && !studentSummary) ||
    (requiresAttendanceSummary && !dashboardAttendanceSummary) ||
    studentsLoading ||
    attendanceLoading ||
    feesLoading
  ) {
    return <DashboardLoadingState role={user.role} />
  }

  const config = buildDashboardConfig(user, students, attendance, fees, communication, alerts, studentSummary, dashboardAttendanceSummary, {
    attendanceUnavailable: Boolean(attendanceSummaryError),
    feesUnavailable: Boolean(feesError),
    alertsUnavailable: alertsLoading || Boolean(alertsError),
  })

  if (!config) {
    return (
      <DashboardErrorState
        message="Authorized dashboard statistics could not be loaded."
        onRetry={() => setStudentSummaryRetry((attempt) => attempt + 1)}
      />
    )
  }

  if (config.stats.length === 0) {
    return <EmptyDashboardState role={user.role} />
  }

  let dashboard: ReactNode
  if (user.role === 'admin' || user.role === 'principal') {
    if (!studentSummary || !dashboardAttendanceSummary) {
      return (
        <DashboardErrorState
          message="Authorized dashboard statistics could not be loaded."
          onRetry={() => {
            setStudentSummaryFailure(null)
            setAttendanceSummaryFailure(null)
            setStudentSummaryRetry((attempt) => attempt + 1)
            setAttendanceSummaryRetry((attempt) => attempt + 1)
          }}
        />
      )
    }
    dashboard = (
      <SchoolDashboard
        user={user}
        config={config}
        studentSummary={studentSummary}
        dashboardAttendanceSummary={dashboardAttendanceSummary}
        profiles={profiles}
        profilesLoading={profilesLoading}
        profilesError={profilesError}
        academicYear={academicYear}
      />
    )
  } else if (user.role === 'finance') {
    dashboard = <FinanceDashboard user={user} config={config} />
  } else {
    dashboard = <TeacherDashboard user={user} config={config} students={students} attendance={attendance} />
  }
  return (
    <>
      {attendanceError ? <div className="attendance-empty-notice" role="alert">{attendanceError} <button type="button" className="student-link" onClick={onRetry}>Try again</button></div> : null}
      {feesError ? <div className="attendance-empty-notice" role="alert">{feesError} <button type="button" className="student-link" onClick={onRetryFees}>Try again</button></div> : null}
      {alertsError ? <div className="attendance-empty-notice" role="alert">{alertsError} <button type="button" className="student-link" onClick={onRetryAlerts}>Try again</button></div> : null}
      {dashboard}
    </>
  )
}

interface DashboardAvailability {
  attendanceUnavailable?: boolean
  feesUnavailable?: boolean
  alertsUnavailable?: boolean
}

function getFinanceBriefSummary(
  feesUnavailable: boolean,
  collections: number,
  outstanding: number,
  overdue: number,
  awaitingApproval: number,
): string {
  if (feesUnavailable) {
    return 'Live fee metrics are currently unavailable.'
  }
  if (collections > 0 || outstanding > 0) {
    return `${formatFeeCurrency(collections)} collected this month. ${formatFeeCurrency(outstanding)} remains outstanding, including ${formatFeeCurrency(overdue)} overdue. ${awaitingApproval} fee reminders await review.`
  }
  return 'No fee invoices or payments have been recorded yet. Add students and generate invoices to begin tracking collections.'
}

function getAttendanceStatSubLabel(attendanceUnavailable: boolean, total: number, authorizedCount: number): string {
  if (attendanceUnavailable) {
    return 'Attendance data unavailable'
  }
  if (!authorizedCount) {
    return 'No active students in authorized scope'
  }
  return `Recording completion: ${total} of ${authorizedCount} authorized students`
}

function getGeneralBriefSummary(total: number, rate: string, scopeText: string, attentionCount: number): string {
  if (total) {
    const attentionSuffix = attentionCount ? ` ${attentionCount} attendance items meet the current attention rules.` : ''
    return `Today's recorded attendance is ${rate} across ${total} student records in ${scopeText}.${attentionSuffix}`
  }
  if (attentionCount) {
    return `No attendance has been recorded today in ${scopeText}. ${attentionCount} items meet the current attention rules based on previously recorded sessions.`
  }
  return `No attendance has been recorded today in ${scopeText}. Add students and mark class attendance to begin tracking daily trends.`
}

interface GeneralStatContext {
  userRole: Role
  authorizedStudentCount: number
  feesUnavailable: boolean
  currentMonthCollections: number
  feeMetrics: { outstanding: number; overdue: number }
  communicationSummary: { awaitingApproval: number; teacherDrafts: number }
  attendanceUnavailable: boolean
  rate: string
  todayTotal: number
  todayPresent: number
  todayAbsent: number
  activeAlertCount: string
  classesCount: number
}

function buildFeeStat(stat: StatItem, ctx: GeneralStatContext): StatItem | null {
  const { feesUnavailable, feeMetrics, currentMonthCollections } = ctx
  switch (stat.label) {
    case 'Collected This Month': {
      const value = feesUnavailable ? '—' : formatFeeCurrency(currentMonthCollections)
      const subLabel = feesUnavailable ? 'Fee data unavailable' : stat.subLabel
      return { ...stat, value, subLabel }
    }
    case 'Outstanding':
      return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(feeMetrics.outstanding) }
    case 'Overdue':
      return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(feeMetrics.overdue) }
    default:
      return null
  }
}

function buildAttendanceStat(stat: StatItem, ctx: GeneralStatContext): StatItem | null {
  const { attendanceUnavailable, rate, todayTotal, authorizedStudentCount, todayPresent, todayAbsent } = ctx
  switch (stat.label) {
    case 'Attendance':
      return {
        ...stat,
        value: attendanceUnavailable ? '—' : rate,
        subLabel: getAttendanceStatSubLabel(attendanceUnavailable, todayTotal, authorizedStudentCount),
      }
    case 'Present':
      return { ...stat, value: attendanceUnavailable ? '—' : String(todayPresent) }
    case 'Absent':
      return { ...stat, value: attendanceUnavailable ? '—' : String(todayAbsent) }
    default:
      return null
  }
}

function buildGeneralStat(stat: StatItem, ctx: GeneralStatContext): StatItem {
  const feeStat = buildFeeStat(stat, ctx)
  if (feeStat) return feeStat

  const attendanceStat = buildAttendanceStat(stat, ctx)
  if (attendanceStat) return attendanceStat

  switch (stat.label) {
    case 'Students': {
      const subLabel = ctx.userRole === 'teacher' ? 'Active students authorized by Supabase' : 'Active student records'
      return { ...stat, value: String(ctx.authorizedStudentCount), subLabel }
    }
    case 'Parent Communications Awaiting Approval':
      return { ...stat, value: String(ctx.communicationSummary.awaitingApproval) }
    case 'Draft Attendance Messages':
      return { ...stat, value: String(ctx.communicationSummary.teacherDrafts) }
    case 'Attendance Alerts':
    case 'Alerts':
    case 'Open alerts':
      return { ...stat, label: 'Alerts', value: ctx.activeAlertCount, subLabel: 'Across attendance, fees, and communication' }
    case 'My Classes':
      if (ctx.userRole === 'teacher') {
        return { ...stat, value: String(ctx.classesCount), subLabel: 'Assigned classes' }
      }
      return stat
    default:
      return stat
  }
}

type FinanceDashboardParams = Readonly<{
  user: SessionUser
  fixture: DashboardConfig
  currentMonthMetrics: ReturnType<typeof getFeeMetrics>
  currentMonthCollections: number
  feeMetrics: ReturnType<typeof getFeeMetrics>
  communicationSummary: ReturnType<typeof getCommunicationSummary>
  feeAttention: AttentionItem[]
  pendingFeeApprovals: AlertItem[]
  feesUnavailable: boolean
  alertsUnavailable: boolean
  fees: FeeState
  students: Student[]
}>

function buildFinanceDashboardConfig(params: FinanceDashboardParams): DashboardConfig {
  const {
    user,
    fixture,
    currentMonthMetrics,
    currentMonthCollections,
    feeMetrics,
    communicationSummary,
    feeAttention,
    pendingFeeApprovals,
    feesUnavailable,
    alertsUnavailable,
    fees,
    students,
  } = params
  const stats = fixture.stats.map((stat) => {
    if (stat.label === 'Expected') return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(currentMonthMetrics.expected) }
    if (stat.label === 'Collected') return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(currentMonthCollections), subLabel: feesUnavailable ? 'Fee data unavailable' : 'This month' }
    if (stat.label === 'Outstanding') return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(feeMetrics.outstanding) }
    if (stat.label === 'Overdue') return { ...stat, value: feesUnavailable ? '—' : formatFeeCurrency(feeMetrics.overdue) }
    if (stat.label === 'Fee Reminders Awaiting Review') {
      return { ...stat, value: String(communicationSummary.feeAwaitingApproval) }
    }
    return stat
  })
  return {
    ...fixture,
    stats,
    morningBrief: {
      summary: getFinanceBriefSummary(
        feesUnavailable,
        currentMonthCollections,
        feeMetrics.outstanding,
        feeMetrics.overdue,
        communicationSummary.feeAwaitingApproval,
      ),
      cta: 'View Fees',
    },
    attention: [
      ...feeAttention,
      ...(!alertsUnavailable && pendingFeeApprovals.length ? [{
        level: 'NOTICE' as const,
        title: 'Fee reminders awaiting review',
        detail: `${pendingFeeApprovals.length} fee reminder${pendingFeeApprovals.length === 1 ? '' : 's'} await approval.`,
        cta: 'Review',
        path: '/communication',
      }] : []),
    ].slice(0, 5),
    trend: feesUnavailable ? [] : getFeeCollectionTrend(fees, students, user),
  }
}

function getDashboardAttendanceCounts(summary: DashboardAttendanceSummary, date: string) {
  const counts = summary.dailyCounts
    .filter((item) => item.date === date)
    .reduce(
      (total, item) => {
        total.present += item.present
        total.late += item.late
        total.absent += item.absent
        return total
      },
      { present: 0, late: 0, absent: 0 },
    )
  const total = counts.present + counts.late + counts.absent
  return {
    ...counts,
    total,
    rate: total ? Math.round(((counts.present + counts.late) / total) * 100) : null,
  }
}

function buildDashboardConfig(
  user: SessionUser,
  students: Student[],
  attendance: AttendanceState,
  fees: FeeState,
  communication: CommunicationState,
  liveAlerts: AlertItem[],
  studentSummary: DashboardStudentSummary | null,
  dashboardAttendanceSummary: DashboardAttendanceSummary | null,
  availability?: DashboardAvailability,
): DashboardConfig | null {
  const attendanceUnavailable = availability?.attendanceUnavailable ?? false
  const feesUnavailable = availability?.feesUnavailable ?? false
  const alertsUnavailable = availability?.alertsUnavailable ?? false
  const fixture = dashboardFixtures[user.role]
  const activeStudentIds = new Set(students.filter((student) => student.status === 'Active').map((student) => student.id))
  const visibleAlerts = liveAlerts.filter((alert) => !alert.studentId || activeStudentIds.has(alert.studentId))
  const communicationSummary = getCommunicationSummary(communication, students, user)
  const feeInvoices = getFeeInvoices(fees, students, user)
  const feeMetrics = getFeeMetrics(feeInvoices)
  const currentMonthInvoices = feeInvoices.filter((invoice) => invoice.month === schoolMonthKey(user.schoolTimezone))
  const currentMonthMetrics = getFeeMetrics(currentMonthInvoices)
  const currentMonthCollections = getFeePaymentsCollected(fees, students, user)
  const pendingFeeApprovals = visibleAlerts.filter((alert) => alert.sourceType === 'COMMUNICATION' && alert.status === 'IN_REVIEW')
  const feeAttention: AttentionItem[] = (alertsUnavailable ? [] : visibleAlerts
    .filter((alert) => alert.sourceType === 'FEE' && alert.status !== 'RESOLVED')
    .slice(0, 3)).map((alert) => alertToAttention(alert, user))

  if (user.role === 'finance') {
    return buildFinanceDashboardConfig({
      user,
      fixture,
      currentMonthMetrics,
      currentMonthCollections,
      feeMetrics,
      communicationSummary,
      feeAttention,
      pendingFeeApprovals,
      feesUnavailable,
      alertsUnavailable,
      fees,
      students,
    })
  }

  if (!studentSummary || !dashboardAttendanceSummary) return null

  const today = schoolDateKey(user.schoolTimezone)
  const todayCounts = getDashboardAttendanceCounts(dashboardAttendanceSummary, today)
  const attendanceAttention = getAttendanceAttention(attendance, students)
  const rate = todayCounts.rate === null ? '—' : `${todayCounts.rate}%`
  const activeAlertCount = alertsUnavailable ? '—' : String(visibleAlerts.filter((alert) => alert.status !== 'RESOLVED').length)
  const authorizedStudentCount = studentSummary.activeStudentCount

  const statContext: GeneralStatContext = {
    userRole: user.role,
    authorizedStudentCount,
    feesUnavailable,
    currentMonthCollections,
    feeMetrics,
    communicationSummary,
    attendanceUnavailable,
    rate,
    todayTotal: todayCounts.total,
    todayPresent: todayCounts.present,
    todayAbsent: todayCounts.absent,
    activeAlertCount,
    classesCount: studentSummary.sectionCounts.length,
  }

  const stats = fixture.stats.map((stat) => buildGeneralStat(stat, statContext))

  const attendanceItems: AttentionItem[] = alertsUnavailable ? [] : visibleAlerts
    .filter((alert) => alert.sourceType === 'ATTENDANCE' && alert.status !== 'RESOLVED')
    .map((alert) => alertToAttention(alert, user))
  const attention = [...attendanceItems, ...feeAttention].slice(0, 5)
  const pendingCommunicationAlerts = visibleAlerts.filter((alert) => alert.sourceType === 'COMMUNICATION' && alert.status === 'IN_REVIEW')
  if (!alertsUnavailable && pendingCommunicationAlerts.length && user.role !== 'teacher') {
    attention.unshift({
      level: 'NOTICE',
      title: 'Parent communications',
      detail: `${pendingCommunicationAlerts.length} message${pendingCommunicationAlerts.length === 1 ? '' : 's'} awaiting approval.`,
      cta: 'Review',
      path: '/communication',
    })
    attention.splice(5)
  }
  const scopeText = user.role === 'teacher' ? 'your assigned classes' : 'the authorized campus'
  const summary = getGeneralBriefSummary(todayCounts.total, rate, scopeText, attendanceAttention.length)

  return {
    ...fixture,
    stats,
    morningBrief: { summary, cta: 'View Attendance' },
    attention,
    trend: getAttendanceTrend(attendance, students),
  }
}

function formatFeeCurrency(amount: number): string {
  return `PKR ${new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 }).format(amount)}`
}

function getFeeAlertPath(alert: AlertItem, role: Role): string {
  if (alert.studentId) {
    return role === 'principal'
      ? `/students/${encodeURIComponent(alert.studentId)}`
      : `/fees/${encodeURIComponent(alert.studentId)}`
  }
  return role === 'principal' ? '/alerts' : '/fees'
}

function getAttendanceAlertPath(alert: AlertItem, timezone?: string | null): string {
  if (alert.studentId) {
    return `/students/${encodeURIComponent(alert.studentId)}`
  }
  if (alert.classId) {
    return `/attendance/take/${encodeURIComponent(alert.classId)}?date=${schoolDateKey(timezone)}`
  }
  return '/attendance'
}

function alertToAttention(alert: AlertItem, user: SessionUser): AttentionItem {
  if (alert.sourceType === 'COMMUNICATION') {
    return {
      level: alert.priority,
      title: alert.title,
      detail: alert.detail,
      cta: 'Review',
      path: user.role === 'finance' ? '/communication' : '/approvals',
    }
  }
  if (alert.sourceType === 'FEE') {
    return {
      level: alert.priority,
      title: alert.title,
      detail: alert.detail,
      cta: 'View Student',
      path: getFeeAlertPath(alert, user.role),
    }
  }
  return {
    level: alert.priority,
    title: alert.title,
    detail: alert.detail,
    cta: alert.studentId ? 'View Student' : 'View Class',
    path: getAttendanceAlertPath(alert, user.schoolTimezone),
  }
}

function getAlertsCountBadge(loading: boolean, count: number): string {
  if (loading) return 'Updating…'
  const suffix = count === 1 ? 'alert' : 'alerts'
  return `${count} ${suffix}`
}

function getAlertSourceLabel(sourceType: AlertItem['sourceType']): string {
  if (sourceType === 'ATTENDANCE') return 'Attendance'
  if (sourceType === 'FEE') return 'Fee'
  return 'Communication'
}

function getAlertActionLabel(alert: AlertItem): string {
  if (alert.sourceType === 'COMMUNICATION') return 'Review message'
  if (alert.studentId) return 'View student'
  if (alert.classId) return 'Take attendance'
  return 'Open'
}

function renderAlertSourceIcon(sourceType: AlertItem['sourceType']) {
  if (sourceType === 'ATTENDANCE') return <CalendarDays size={12} />
  if (sourceType === 'FEE') return <CircleDollarSign size={12} />
  return <MessageSquareText size={12} />
}

type AlertsContentOptions = Readonly<{
  loading: boolean
  error: string
  filteredAlerts: AlertItem[]
  onRetry: () => void
  sourceFilter: string
  priorityFilter: string
  searchQuery: string
  handleOpen: (alert: AlertItem) => void
  userTimezone?: string | null
}>

function renderAlertsContent(options: AlertsContentOptions): ReactNode {
  const {
    loading,
    error,
    filteredAlerts,
    onRetry,
    sourceFilter,
    priorityFilter,
    searchQuery,
    handleOpen,
    userTimezone,
  } = options
  if (loading) {
    return <output className="empty-state-card">Loading live alerts…</output>
  }
  if (error) {
    return (
      <div className="empty-state-card" role="alert">
        <h2>We couldn't load alerts</h2>
        <p>{error}</p>
        <button type="button" className="primary-button small-button" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  if (filteredAlerts.length === 0) {
    return (
      <div className="empty-state-card">
        <div className="empty-icon">
          <BellRing size={22} />
        </div>
        <h2>No alerts matching criteria</h2>
        <p>
          {sourceFilter !== 'ALL' || priorityFilter !== 'ALL' || searchQuery.trim()
            ? 'No alerts match your current filter settings. Try clearing the filter or search.'
            : 'Everything is currently in a healthy state for your authorized scope.'}
        </p>
      </div>
    )
  }
  return (
    <div className="alerts-grid">
      {filteredAlerts.map((alert) => {
        const priorityClass = alert.priority.toLowerCase()
        const sourceLabel = getAlertSourceLabel(alert.sourceType)
        const actionLabel = getAlertActionLabel(alert)

        return (
          <article key={alert.id} className={`alert-card priority-${priorityClass}`}>
            <div className="alert-card-header">
              <div className="alert-badges-group">
                <span className={`alert-priority-badge priority-${priorityClass}`}>
                  {alert.priority.charAt(0) + alert.priority.slice(1).toLowerCase()}
                </span>
                <span className="alert-source-badge">
                  {renderAlertSourceIcon(alert.sourceType)}
                  {sourceLabel}
                </span>
                <span className="alert-status-badge">
                  {alert.status.toLowerCase().replace('_', ' ')}
                </span>
              </div>
              <span className="alert-timestamp">
                <CalendarDays size={12} />
                {formatInSchoolTimezone(new Date(alert.createdAt), userTimezone, 'en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
              </span>
            </div>

            <div className="alert-card-body">
              <div className="alert-card-copy">
                <h3 className="alert-card-title">{alert.title}</h3>
                <p className="alert-card-detail">{alert.detail}</p>
              </div>
              <div className="alert-card-action-wrap">
                <button
                  type="button"
                  className="alert-action-btn"
                  onClick={() => handleOpen(alert)}
                >
                  <span>{actionLabel}</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}

function AlertsPage({
  user,
  alerts,
  loading,
  error,
  onRetry,
}: Readonly<{
  user: SessionUser
  alerts: AlertItem[]
  loading: boolean
  error: string
  onRetry: () => void
}>) {
  const navigate = useNavigate()
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'ATTENDANCE' | 'FEE' | 'COMMUNICATION'>('ALL')
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'NOTICE'>('ALL')
  const [searchQuery, setSearchQuery] = useState('')

  const counts = useMemo(() => {
    return {
      all: alerts.length,
      attendance: alerts.filter((a) => a.sourceType === 'ATTENDANCE').length,
      fee: alerts.filter((a) => a.sourceType === 'FEE').length,
      communication: alerts.filter((a) => a.sourceType === 'COMMUNICATION').length,
      high: alerts.filter((a) => a.priority === 'HIGH').length,
      medium: alerts.filter((a) => a.priority === 'MEDIUM').length,
      notice: alerts.filter((a) => a.priority === 'NOTICE').length,
    }
  }, [alerts])

  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      if (sourceFilter !== 'ALL' && alert.sourceType !== sourceFilter) return false
      if (priorityFilter !== 'ALL' && alert.priority !== priorityFilter) return false
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim()
        const matchesTitle = alert.title.toLowerCase().includes(query)
        const matchesDetail = alert.detail.toLowerCase().includes(query)
        if (!matchesTitle && !matchesDetail) return false
      }
      return true
    })
  }, [alerts, sourceFilter, priorityFilter, searchQuery])

  const handleOpen = (alert: AlertItem) => {
    if (alert.sourceType === 'COMMUNICATION') {
      void navigate(user.role === 'admin' || user.role === 'principal' ? '/approvals' : '/communication')
      return
    }
    if (alert.studentId) {
      void navigate(`/students/${encodeURIComponent(alert.studentId)}`)
      return
    }
    if (alert.classId) {
      void navigate(`/attendance/take/${encodeURIComponent(alert.classId)}`)
      return
    }
    void navigate('/alerts')
  }

  return (
    <section className="alerts-page">
      <div className="students-heading alerts-heading">
        <div>
          <h1>Alerts</h1>
          <p className="students-intro alerts-intro">Prioritized operational notifications requiring administrative attention.</p>
        </div>
        <div className="students-actions alerts-header-actions">
          <span className="status-pill active">
            <Bell size={13} />
            {getAlertsCountBadge(loading, filteredAlerts.length)}
          </span>
          <button
            type="button"
            className="secondary-button small-button"
            onClick={onRetry}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <div className="alerts-toolbar">
        <div className="alerts-tabs" role="tablist" aria-label="Filter alerts by category">
          <button
            type="button"
            role="tab"
            aria-selected={sourceFilter === 'ALL'}
            className={`alerts-tab ${sourceFilter === 'ALL' ? 'active' : ''}`}
            onClick={() => setSourceFilter('ALL')}
          >
            All <span className="alerts-tab-count">{counts.all}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceFilter === 'ATTENDANCE'}
            className={`alerts-tab ${sourceFilter === 'ATTENDANCE' ? 'active' : ''}`}
            onClick={() => setSourceFilter('ATTENDANCE')}
          >
            Attendance <span className="alerts-tab-count">{counts.attendance}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceFilter === 'FEE'}
            className={`alerts-tab ${sourceFilter === 'FEE' ? 'active' : ''}`}
            onClick={() => setSourceFilter('FEE')}
          >
            Fees <span className="alerts-tab-count">{counts.fee}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={sourceFilter === 'COMMUNICATION'}
            className={`alerts-tab ${sourceFilter === 'COMMUNICATION' ? 'active' : ''}`}
            onClick={() => setSourceFilter('COMMUNICATION')}
          >
            Communication <span className="alerts-tab-count">{counts.communication}</span>
          </button>
        </div>

        <div className="alerts-toolbar-right">
          <div className="alerts-search-box">
            <Search size={14} />
            <input
              type="search"
              placeholder="Filter alerts..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label="Filter alerts by text"
            />
            {searchQuery ? (
              <button
                type="button"
                className="alerts-search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                <X size={12} />
              </button>
            ) : null}
          </div>

          <select
            className="alerts-priority-select"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as typeof priorityFilter)}
            aria-label="Filter by priority"
          >
            <option value="ALL">All priorities</option>
            <option value="HIGH">High priority ({counts.high})</option>
            <option value="MEDIUM">Medium priority ({counts.medium})</option>
            <option value="NOTICE">Notice ({counts.notice})</option>
          </select>
        </div>
      </div>

      {renderAlertsContent({
        loading,
        error,
        filteredAlerts,
        onRetry,
        sourceFilter,
        priorityFilter,
        searchQuery,
        handleOpen,
        userTimezone: user.schoolTimezone,
      })}
    </section>
  )
}

type ApprovalsContentOptions = Readonly<{
  loading: boolean
  error: string
  items: CommunicationMessageView[]
  onRetry: () => void
  userTimezone: string | null | undefined
  rejectReason: Record<string, string>
  setRejectReason: React.Dispatch<React.SetStateAction<Record<string, string>>>
  onOperation: (operation: CommunicationOperation) => Promise<boolean>
}>

function renderApprovalsContent(options: ApprovalsContentOptions): ReactNode {
  const {
    loading,
    error,
    items,
    onRetry,
    userTimezone,
    rejectReason,
    setRejectReason,
    onOperation,
  } = options
  if (loading) {
    return <output className="empty-state-card">Loading communication approvals…</output>
  }
  if (error) {
    return (
      <div className="empty-state-card" role="alert">
        <h2>We couldn't load approvals</h2>
        <p>{error}</p>
        <button type="button" className="primary-button small-button" onClick={onRetry}>Try again</button>
      </div>
    )
  }
  if (items.length === 0) {
    return (
      <div className="empty-state-card">
        <div className="empty-icon">
          <ShieldCheck size={22} />
        </div>
        <h2>No pending approvals</h2>
        <p>Submitted parent communication will appear here for review.</p>
      </div>
    )
  }
  return (
    <div className="alerts-grid">
      {items.map((message) => (
        <article key={message.id} className="alert-card priority-notice approval-card">
          <div className="alert-card-header">
            <div className="alert-badges-group">
              <span className="alert-priority-badge priority-notice">
                Pending review
              </span>
              <span className="alert-source-badge">
                <MessageSquareText size={12} />
                {message.channel}
              </span>
              <span className="alert-status-badge">
                {message.sourceType.toLowerCase()}
              </span>
            </div>
            <span className="alert-timestamp">
              <CalendarDays size={12} />
              {formatInSchoolTimezone(new Date(message.createdAt), userTimezone, 'en-PK', { day: '2-digit', month: 'short', year: 'numeric' })}
            </span>
          </div>

          <div className="alert-card-body">
            <div className="alert-card-copy">
              <h3 className="alert-card-title">{message.type}</h3>
              <p className="alert-card-detail">
                <strong>{message.student.firstName} {message.student.lastName}</strong> · Guardian: {message.guardianName}
              </p>
              <p className="alert-card-detail">{message.message}</p>
            </div>
          </div>

          <div className="approval-action-box">
            <input
              type="text"
              className="approval-reason-input"
              value={rejectReason[message.id] ?? ''}
              onChange={(event) => setRejectReason((current) => ({ ...current, [message.id]: event.target.value }))}
              placeholder="Optional rejection reason..."
            />
            <div className="approval-buttons">
              <button
                type="button"
                className="primary-button small-button"
                onClick={() => onOperation({ type: 'approve', messageId: message.id })}
              >
                Approve
              </button>
              <button
                type="button"
                className="secondary-button small-button danger-button"
                onClick={() => onOperation({ type: 'reject', messageId: message.id, reason: rejectReason[message.id] || 'Please revise the communication before sending.' })}
              >
                Reject
              </button>
            </div>
          </div>
        </article>
      ))}
    </div>
  )
}

function ApprovalsPage({
  user,
  students,
  communication,
  loading,
  error,
  onRetry,
  onOperation,
}: Readonly<{
  user: SessionUser
  students: Student[]
  communication: CommunicationState
  loading: boolean
  error: string
  onRetry: () => void
  onOperation: (operation: CommunicationOperation) => Promise<boolean>
}>) {
  const items = useMemo(
    () => getAccessibleCommunication(communication, students, user).filter((message) => message.status === 'AWAITING_APPROVAL'),
    [communication, students, user],
  )
  const [rejectReason, setRejectReason] = useState<Record<string, string>>({})

  if (user.role !== 'admin' && user.role !== 'principal') {
    return (
      <section className="alerts-page">
        <div className="empty-state-card">
          <div className="empty-icon">
            <ShieldCheck size={22} />
          </div>
          <h2>Approvals unavailable</h2>
          <p>You do not have permission to review student communication approvals.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="alerts-page">
      <div className="students-heading alerts-heading">
        <div>
          <h1>Approval Center</h1>
          <p className="students-intro alerts-intro">Review and authorize pending student communications and updates.</p>
        </div>
        <div className="students-actions alerts-header-actions">
          <span className="status-pill active">
            <CheckCircle2 size={13} />
            {items.length} pending
          </span>
          <button
            type="button"
            className="secondary-button small-button"
            onClick={onRetry}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <div className="help-banner">
        <strong>Helpful tip:</strong> Review messages before they are marked as sent.
      </div>

      {renderApprovalsContent({
        loading,
        error,
        items,
        onRetry,
        userTimezone: user.schoolTimezone,
        rejectReason,
        setRejectReason,
        onOperation,
      })}
    </section>
  )
}

function DashboardLoadingState({ role }: Readonly<{ role: Role }>) {
  const isTeacher = role === 'teacher'

  return (
    <section className="dashboard-page">
      <div className="skeleton hero-skeleton" />
      <div className="stats-grid">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="skeleton stat-skeleton" />
        ))}
      </div>
      <div className="dashboard-grid">
        <div className="skeleton panel-skeleton" />
        <div className="skeleton panel-skeleton small-panel" />
      </div>
      {!isTeacher ? <div className="skeleton chart-skeleton" /> : null}
    </section>
  )
}

function DashboardErrorState({ message, onRetry }: Readonly<{ message: string; onRetry: () => void }>) {
  return (
    <section className="dashboard-page">
      <div className="empty-state-card error-card">
        <div className="empty-icon error-icon">
          <AlertTriangle size={22} />
        </div>
        <h1>We couldn't load the dashboard.</h1>
        <p>{message}</p>
        <button type="button" className="primary-button small-button" onClick={onRetry}>Try Again</button>
      </div>
    </section>
  )
}

function EmptyDashboardState({ role }: Readonly<{ role: Role }>) {
  const heading = role === 'teacher' ? 'No class data yet.' : 'No dashboard data yet.'
  const text =
    role === 'teacher'
      ? 'Attendance and class information will appear here after the class schedule is added.'
      : 'Dashboard information will appear here after attendance and school data is added.'

  return (
    <section className="dashboard-page">
      <div className="empty-state-card">
        <div className="empty-icon">
          <ClipboardCheck size={22} />
        </div>
        <h1>{heading}</h1>
        <p>{text}</p>
        <button type="button" className="primary-button small-button">Go to Attendance</button>
      </div>
    </section>
  )
}

function SchoolDashboard({
  user,
  config,
  studentSummary,
  dashboardAttendanceSummary,
  profiles,
  profilesLoading,
  profilesError,
  academicYear,
}: Readonly<{
  user: SessionUser
  config: DashboardConfig
  studentSummary: DashboardStudentSummary
  dashboardAttendanceSummary: DashboardAttendanceSummary
  profiles: SchoolUser[]
  profilesLoading: boolean
  profilesError: string
  academicYear: string | null
}>) {
  const navigate = useNavigate()
  const attendanceStat = config.stats.find((stat) => stat.label === 'Attendance')

  return (
    <section className="dashboard-page executive-dashboard">
      <DashboardHeader user={user} title={user.role === 'admin' ? 'Executive Dashboard' : 'School Operations Dashboard'} academicYear={academicYear} />

      <ExecutiveKpiGrid
        stats={config.stats}
        campusId={user.campusId}
        profiles={profiles}
        profilesLoading={profilesLoading}
        profilesError={profilesError}
      />

      <div className="executive-analytics-grid">
        <DashboardSection
          title="Attendance Overview"
          icon={<CalendarDays size={18} className="panel-title-icon text-blue" />}
          badgeText=""
        >
          <AttendanceOverview
            summary={dashboardAttendanceSummary}
            schoolTimezone={user.schoolTimezone}
            currentRate={attendanceStat?.value ?? '—'}
          />
        </DashboardSection>
        <DashboardSection
          title="Student Distribution"
          icon={<Users size={18} className="panel-title-icon text-blue" />}
          badgeText={`${studentSummary.activeStudentCount} students`}
        >
          <StudentDistribution summary={studentSummary} />
        </DashboardSection>
      </div>

      <div className="executive-operations-grid">
        <DashboardSection title="Needs Attention" badgeText={`${config.attention.length} items`}>
          <AttentionList items={config.attention} onNavigate={navigate} />
        </DashboardSection>
        <DashboardSection title="Quick Actions" badgeText="Shortcuts">
          <QuickActions actions={config.quickActions} navigate={navigate} />
        </DashboardSection>
      </div>
    </section>
  )
}

function getTeacherSubLabel(loading: boolean, error: string): string {
  if (loading) return 'Loading teacher records'
  if (error) return 'Teacher data unavailable'
  return 'Active teachers'
}

function getKpiDisplayLabel(label: string): string {
  if (label === 'Students') return 'Total Students'
  if (label === 'Collected This Month') return 'Fees Collected'
  return label
}

function ExecutiveKpiGrid({
  stats,
  campusId,
  profiles,
  profilesLoading,
  profilesError,
}: Readonly<{
  stats: StatItem[]
  campusId: string | null
  profiles: SchoolUser[]
  profilesLoading: boolean
  profilesError: string
}>) {
  const labels = ['Students', 'Attendance', 'Collected This Month', 'Total Teachers']
  const selectedStats = labels.flatMap((label) => {
    if (label === 'Total Teachers') {
      const activeTeachers = profiles.filter((profile) => (
        profile.role === 'teacher' &&
        profile.status === 'Active' &&
        (!campusId || profile.campusId === campusId)
      ))
      return [{
        label,
        value: profilesLoading || profilesError ? '—' : String(activeTeachers.length),
        subLabel: getTeacherSubLabel(profilesLoading, profilesError),
        tone: 'purple' as const,
        icon: GraduationCap,
      }]
    }
    const stat = stats.find((item) => item.label === label)
    if (!stat) return []
    return [{ ...stat, label: getKpiDisplayLabel(label) }]
  })

  return (
    <div className="executive-kpi-grid">
      {selectedStats.map((stat) => <StatCard key={stat.label} stat={stat} />)}
    </div>
  )
}

function AttendanceOverviewEmpty({ error }: Readonly<{ error: boolean }>) {
  const title = error ? 'Attendance data is unavailable' : 'No attendance data recorded yet.'
  const message = error ? 'Retry attendance to refresh this overview.' : 'Recorded attendance sessions will appear here.'
  return (
    <div className="executive-chart-empty" role={error ? 'alert' : undefined}>
      <span className="executive-empty-icon"><ClipboardCheck size={18} /></span>
      <strong>{title}</strong>
      <p>{message}</p>
    </div>
  )
}

const ATTENDANCE_SERIES_COLORS = [
  'var(--camvia-blue)',
  'var(--camvia-purple)',
  'var(--camvia-teal)',
  'var(--camvia-warning)',
  'var(--camvia-indigo)',
  'var(--camvia-cyan)',
  'var(--camvia-success)',
  'var(--camvia-blue-light)',
  'var(--camvia-purple-light)',
  'var(--camvia-blue-hover)',
]

const ATTENDANCE_TIMEFRAME_OPTIONS: Array<{ value: AttendanceOverviewTimeframe; label: string }> = [
  { value: 'today', label: 'Today' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
]

function buildTopRoundedBarPath(
  x: number,
  y: number,
  width: number,
  height: number,
  radius = 2,
): string {
  if (height <= 0) return ''
  const r = Math.min(radius, width / 2, height)
  const bottom = y + height
  const right = x + width
  return `M ${x},${bottom} L ${x},${y + r} Q ${x},${y} ${x + r},${y} L ${right - r},${y} Q ${right},${y} ${right},${y + r} L ${right},${bottom} Z`
}

function getAttendanceBarGap(seriesCount: number): number {
  if (seriesCount > 8) return 1.5
  if (seriesCount > 1) return 2.5
  return 0
}

function AttendanceChartLegend({
  series,
  highlightedSeries,
  onToggleSeries,
}: Readonly<{
  series: GroupedAttendanceSeries[]
  highlightedSeries: string | null
  onToggleSeries: (key: string) => void
}>) {
  return (
    <div className="attendance-chart-legend" aria-label="Class legend">
      {series.map((item, index) => {
        const color = ATTENDANCE_SERIES_COLORS[index % ATTENDANCE_SERIES_COLORS.length]
        const isSelected = highlightedSeries === item.key
        const isLow = item.averageRate !== null && item.averageRate < 75
        return (
          <button
            key={item.key}
            type="button"
            className={`attendance-legend-item${isSelected ? ' is-selected' : ''}`}
            aria-pressed={isSelected}
            onClick={() => onToggleSeries(item.key)}
          >
            <span className="attendance-legend-swatch" style={{ backgroundColor: color }} aria-hidden="true" />
            <span className="attendance-legend-label">{item.label}</span>
            {isLow ? <span className="attendance-legend-low">Below 75%</span> : null}
          </button>
        )
      })}
    </div>
  )
}

function AttendanceOverview({
  summary,
  schoolTimezone,
  currentRate,
}: Readonly<{
  summary: DashboardAttendanceSummary
  schoolTimezone?: string | null
  currentRate: string
}>) {
  const [timeframe, setTimeframe] = useState<AttendanceOverviewTimeframe>('weekly')
  const [activeBar, setActiveBar] = useState<{
    bucketKey: string
    seriesKey: string
    leftPct: number
    topPct: number
    placeBelowTop: boolean
  } | null>(null)
  const [highlightedSeries, setHighlightedSeries] = useState<string | null>(null)

  const chartData = useMemo(
    () => getGroupedAttendanceChartDataFromDailyCounts(
      summary.classNames,
      summary.dailyCounts,
      timeframe,
      schoolTimezone,
    ),
    [summary, timeframe, schoolTimezone],
  )

  if (!chartData.buckets.length || !chartData.series.length) {
    return <AttendanceOverviewEmpty error={false} />
  }

  const width = 640
  const height = 176
  const left = 46
  const right = 18
  const top = 14
  const bottom = 26
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const bucketCount = chartData.buckets.length
  const seriesCount = chartData.series.length
  const slotWidth = plotWidth / Math.max(bucketCount, 1)
  const maxGroupWidth = slotWidth * 0.84
  const barGap = getAttendanceBarGap(seriesCount)
  const barWidth = Math.max(4, Math.min(20, (maxGroupWidth - barGap * (seriesCount - 1)) / seriesCount))
  const totalGroupWidth = seriesCount * barWidth + barGap * (seriesCount - 1)

  const activeBucket = activeBar
    ? chartData.buckets.find((bucket) => bucket.key === activeBar.bucketKey) ?? null
    : null
  const activeSeries = activeBar
    ? chartData.series.find((series) => series.key === activeBar.seriesKey) ?? null
    : null
  const activeCell = activeBucket && activeSeries ? activeBucket.values[activeSeries.key] : null

  return (
    <div className="attendance-overview">
      <div className="attendance-timeframe-row">
        <div className="attendance-timeframe-tabs" role="tablist" aria-label="Attendance timeframe">
          {ATTENDANCE_TIMEFRAME_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="tab"
              aria-selected={timeframe === option.value}
              className={`attendance-timeframe-tab${timeframe === option.value ? ' is-active' : ''}`}
              onClick={() => {
                setTimeframe(option.value)
                setActiveBar(null)
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="attendance-chart-summary">
        <div className="attendance-summary-primary">
          <span className="attendance-summary-label">Today&apos;s attendance</span>
          <div className="attendance-summary-rate-row">
            <strong className="attendance-summary-rate">{currentRate}</strong>
            {chartData.averageRate > 0 ? (
              <span className="attendance-avg-badge">
                {chartData.avgLabel}: {chartData.averageRate}%
              </span>
            ) : null}
          </div>
        </div>
        <div className="attendance-summary-meta">
          <div className="attendance-meta-item">
            <span className="attendance-meta-label">Highest</span>
            <strong className="attendance-meta-val">{chartData.highestRate}%</strong>
          </div>
          <div className="attendance-meta-item">
            <span className="attendance-meta-label">Lowest</span>
            <strong className="attendance-meta-val">{chartData.lowestRate}%</strong>
          </div>
        </div>
      </div>

      <div className="attendance-chart-wrap">
        {activeBucket && activeSeries && activeCell && activeBar ? (
          <output
            className="attendance-chart-tooltip"
            style={{
              left: `${activeBar.leftPct}%`,
              top: `${activeBar.topPct}%`,
              transform: activeBar.placeBelowTop ? 'translate(-50%, 8px)' : 'translate(-50%, calc(-100% - 8px))',
            }}
          >
            <strong>{activeBucket.fullLabel} · {activeSeries.label}</strong>
            <span>{activeCell.rate === null ? 'No records' : `${activeCell.rate}% attendance`}</span>
            {activeCell.total > 0 ? <span>{activeCell.present + activeCell.late}/{activeCell.total} present</span> : null}
          </output>
        ) : null}
        <svg
          className="attendance-chart"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`Attendance percentage by class for ${chartData.periodLabel}`}
        >
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = top + ((100 - tick) / 100) * plotHeight
            return (
              <g key={tick}>
                <line
                  className={tick === 0 ? 'attendance-chart-baseline' : 'attendance-chart-gridline'}
                  x1={left}
                  y1={y}
                  x2={width - right}
                  y2={y}
                />
                <text x={left - 10} y={y + 4} textAnchor="end">{tick}%</text>
              </g>
            )
          })}
          {chartData.buckets.map((bucket, bucketIndex) => {
            const slotCenterX = left + slotWidth * (bucketIndex + 0.5)
            const groupStartX = slotCenterX - totalGroupWidth / 2
            return (
              <g key={bucket.key}>
                {chartData.series.map((series, seriesIndex) => {
                  const cell = bucket.values[series.key]
                  const rate = cell?.rate ?? 0
                  const clamped = Math.max(0, Math.min(100, rate))
                  const barHeight = cell?.rate === null ? 0 : (clamped / 100) * plotHeight
                  const barX = groupStartX + seriesIndex * (barWidth + barGap)
                  const barY = top + plotHeight - barHeight
                  const barPath = buildTopRoundedBarPath(barX, barY, barWidth, barHeight, 2)
                  const color = ATTENDANCE_SERIES_COLORS[seriesIndex % ATTENDANCE_SERIES_COLORS.length]
                  const isActive = activeBar?.bucketKey === bucket.key && activeBar?.seriesKey === series.key
                  const isDimmed = highlightedSeries !== null && highlightedSeries !== series.key
                  const rateLabel = cell?.rate === null ? 'No records' : `${cell?.rate}% attendance`
                  const nextActiveBar = {
                    bucketKey: bucket.key,
                    seriesKey: series.key,
                    leftPct: Math.min(84, Math.max(16, ((barX + barWidth / 2) / width) * 100)),
                    topPct: Math.max(6, Math.min(72, (barY / height) * 100)),
                    placeBelowTop: barY / height < 0.42,
                  }
                  return (
                    <g
                      key={`${bucket.key}-${series.key}`}
                      className={`attendance-chart-column-group${isActive ? ' is-active' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                      onMouseEnter={() => setActiveBar(nextActiveBar)}
                      onMouseLeave={() => setActiveBar(null)}
                      onFocus={() => setActiveBar(nextActiveBar)}
                      onBlur={() => setActiveBar(null)}
                      onTouchStart={() => setActiveBar(nextActiveBar)}
                      tabIndex={0}
                      role="button"
                      aria-label={`${bucket.fullLabel}, ${series.label}: ${rateLabel}`}
                    >
                      <rect
                        className="attendance-chart-column-hit"
                        x={barX - 1.5}
                        y={top}
                        width={barWidth + 3}
                        height={plotHeight}
                      />
                      {barPath ? <path className="attendance-chart-column" d={barPath} style={{ fill: color }} /> : null}
                    </g>
                  )
                })}
                <text className="attendance-chart-day" x={slotCenterX} y={height - 8} textAnchor="middle">{bucket.label}</text>
              </g>
            )
          })}
        </svg>
      </div>

      <AttendanceChartLegend
        series={chartData.series}
        highlightedSeries={highlightedSeries}
        onToggleSeries={(key) => setHighlightedSeries((current) => (current === key ? null : key))}
      />

      {chartData.lowSeriesLabels.length > 0 ? (
        <p className="attendance-chart-note">
          Below 75% standard: {chartData.lowSeriesLabels.join(', ')}
        </p>
      ) : null}
    </div>
  )
}

function formatClassName(name: string): string {
  const trimmed = (name || '').trim()
  if (!trimmed) return 'Unassigned'
  if (/^\d+$/.test(trimmed)) {
    return `Class ${trimmed}`
  }
  return trimmed
}

function StudentDistribution({ summary }: Readonly<{ summary: DashboardStudentSummary }>) {
  const { groups, totalClasses, avgClassSize, topClassName } = useMemo(() => {
    const counts = new Map<string, number>()
    for (const { className, studentCount } of summary.classCounts) {
      const label = formatClassName(className)
      counts.set(label, (counts.get(label) ?? 0) + studentCount)
    }
    const visible = [...counts.entries()]
      .map(([label, count]) => ({ label, count }))
      .sort((left, right) => compareClassNames(left.label, right.label))
    const sortedByCount = [...visible]
      .sort((left, right) => right.count - left.count || compareClassNames(left.label, right.label))
    const totalCls = visible.length
    const avg = totalCls > 0 ? Math.round(summary.activeStudentCount / totalCls) : 0
    const top = sortedByCount.length > 0 ? sortedByCount[0].label : '—'

    return {
      groups: visible,
      totalClasses: totalCls,
      avgClassSize: avg,
      topClassName: top,
    }
  }, [summary])

  if (!summary.activeStudentCount) {
    return (
      <div className="executive-chart-empty">
        <span className="executive-empty-icon"><Users size={18} /></span>
        <strong>No student records yet</strong>
        <p>Students will be grouped by class when records are available.</p>
      </div>
    )
  }

  const colors = ATTENDANCE_SERIES_COLORS
  const radius = 48
  const circumference = 2 * Math.PI * radius
  const segments = groups.map((group, index) => ({
    group,
    length: (group.count / summary.activeStudentCount) * circumference,
    offset: (groups.slice(0, index).reduce((total, previous) => total + previous.count, 0) / summary.activeStudentCount) * circumference,
  }))

  return (
    <div className="student-distribution">
      <div className="distribution-body">
        <div className="distribution-donut">
          <svg viewBox="0 0 120 120" role="img" aria-label={`Student distribution across ${groups.length} class groups`}>
            <circle className="distribution-track" cx="60" cy="60" r={radius} />
            {segments.map(({ group, length, offset }, index) => (
              <circle
                key={group.label}
                className="distribution-segment"
                cx="60"
                cy="60"
                r={radius}
                stroke={colors[index % colors.length]}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
              >
                <title>{`${group.label}: ${group.count} students`}</title>
              </circle>
            ))}
          </svg>
          <div className="distribution-total">
            <strong>{summary.activeStudentCount}</strong>
            <span>students</span>
          </div>
        </div>
        <ul className={groups.length > 5 ? 'distribution-legend is-multi-col' : 'distribution-legend'}>
          {groups.map((group, index) => {
            const pct = Math.round((group.count / summary.activeStudentCount) * 100)
            const color = colors[index % colors.length]
            return (
              <li key={group.label} className="distribution-legend-item">
                <div className="distribution-legend-header">
                  <span className="distribution-label">
                    <i style={{ backgroundColor: color }} />
                    <span title={group.label}>{group.label}</span>
                  </span>
                  <span className="distribution-count">
                    <strong>{group.count}</strong>
                    <small>{pct}%</small>
                  </span>
                </div>
                <div className="distribution-bar-track">
                  <div
                    className="distribution-bar-fill"
                    style={{
                      width: `${Math.max(pct, group.count > 0 ? 2 : 0)}%`,
                      backgroundColor: color,
                    }}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </div>

      <div className="distribution-footer">
        <div className="distribution-summary-item">
          <span className="distribution-summary-label">Total classes</span>
          <strong className="distribution-summary-val">{totalClasses}</strong>
        </div>
        <div className="distribution-summary-item">
          <span className="distribution-summary-label">Avg class size</span>
          <strong className="distribution-summary-val">{avgClassSize}</strong>
        </div>
        <div className="distribution-summary-item">
          <span className="distribution-summary-label">Largest class</span>
          <strong className="distribution-summary-val" title={topClassName}>{topClassName}</strong>
        </div>
      </div>
    </div>
  )
}

function FinanceDashboard({ user, config }: Readonly<{ user: SessionUser; config: DashboardConfig }>) {
  const navigate = useNavigate()

  return (
    <section className="dashboard-page">
      <DashboardHeader user={user} title="Finance Dashboard" />

      <DashboardKpiGrid stats={config.stats} />

      {config.morningBrief ? (
        <MorningBrief
          summary={config.morningBrief.summary}
          cta={config.morningBrief.cta}
          onAction={() => navigate('/fees')}
        />
      ) : null}

      <div className="dashboard-grid">
        <DashboardSection title="Needs Attention">
          <AttentionList items={config.attention} onNavigate={navigate} />
        </DashboardSection>

        <DashboardSection title="Quick Actions">
          <QuickActions actions={config.quickActions} navigate={navigate} />
        </DashboardSection>
      </div>

      <DashboardSection title="Collections — This Month">
        <SimpleTrendChart data={config.trend} emptyMessage="Collection trend will appear after payments are recorded." />
      </DashboardSection>
    </section>
  )
}

function renderTeacherClasses(
  sortedClasses: AttendanceClass[],
  filteredClasses: Array<{ cls: AttendanceClass; isRecorded: boolean }>,
  navigate: (to: string) => void,
  today: string,
): ReactNode {
  if (!sortedClasses.length) {
    return <p className="student-muted empty-classes-note">No classes are assigned to you.</p>
  }
  if (!filteredClasses.length) {
    return (
      <div className="empty-state-card">
        <p>No classes match your search or filter.</p>
      </div>
    )
  }
  return (
    <div className="teacher-classes-grid">
      {filteredClasses.map(({ cls, isRecorded }) => (
        <article className={`teacher-class-card ${isRecorded ? 'is-recorded' : 'is-pending'}`} key={cls.id}>
          <div className="teacher-class-card-top">
            <div className="teacher-class-badge-row">
              <span className="teacher-class-code">{cls.className}-{cls.section}</span>
              <span className={`status-pill ${isRecorded ? 'success' : 'pending'}`}>
                {isRecorded ? <CheckCircle2 size={12} /> : null}
                {isRecorded ? 'Recorded' : 'Pending'}
              </span>
            </div>
            <h4 className="teacher-class-label">Class {cls.className}, Section {cls.section}</h4>
          </div>

          <div className="teacher-class-meta">
            <span className="teacher-class-meta-item">
              <Users size={13} />
              <span>{cls.students.length} students</span>
            </span>
            <span className="teacher-class-meta-item">
              <CalendarDays size={13} />
              <span>Daily session</span>
            </span>
          </div>

          <div className="teacher-class-action">
            <button
              type="button"
              className={isRecorded ? 'secondary-button small-button' : 'primary-button small-button'}
              onClick={() => navigate(`/attendance/take/${encodeURIComponent(cls.id)}?date=${today}`)}
            >
              {isRecorded ? (
                <>
                  <span>Review Attendance</span>
                  <ArrowRight size={13} />
                </>
              ) : (
                <>
                  <ClipboardCheck size={13} />
                  <span>Take Attendance</span>
                </>
              )}
            </button>
          </div>
        </article>
      ))}
    </div>
  )
}

function TeacherDashboard({
  user,
  config,
  students,
  attendance,
}: Readonly<{
  user: SessionUser
  config: DashboardConfig
  students: Student[]
  attendance?: AttendanceState
}>) {
  const navigate = useNavigate()
  const today = schoolDateKey(user.schoolTimezone)
  const [filter, setFilter] = useState<'all' | 'pending' | 'recorded'>('all')
  const [query, setQuery] = useState('')

  const sortedClasses = useMemo(() => {
    return [...getAttendanceClasses(students)].sort((a, b) => {
      const classCmp = compareClassNames(a.className, b.className)
      if (classCmp !== 0) return classCmp
      return compareNaturalText(a.section, b.section)
    })
  }, [students])

  const classStatusList = useMemo(() => {
    return sortedClasses.map((cls) => {
      const isRecorded = attendance ? Boolean(getSessionForClass(attendance, today, cls)) : false
      return {
        cls,
        isRecorded,
      }
    })
  }, [sortedClasses, attendance, today])

  const counts = useMemo(() => {
    const recorded = classStatusList.filter((item) => item.isRecorded).length
    return {
      all: classStatusList.length,
      recorded,
      pending: classStatusList.length - recorded,
    }
  }, [classStatusList])

  const filteredClasses = useMemo(() => {
    return classStatusList.filter(({ cls, isRecorded }) => {
      if (filter === 'pending' && isRecorded) return false
      if (filter === 'recorded' && !isRecorded) return false
      if (query.trim()) {
        const q = query.toLowerCase().trim()
        const matchName = cls.className.toLowerCase().includes(q)
        const matchSec = cls.section.toLowerCase().includes(q)
        const matchCombined = `${cls.className}-${cls.section}`.toLowerCase().includes(q)
        if (!matchName && !matchSec && !matchCombined) return false
      }
      return true
    })
  }, [classStatusList, filter, query])

  return (
    <section className="dashboard-page">
      <DashboardHeader user={user} title="Teacher Dashboard" />

      <DashboardKpiGrid stats={config.stats} />

      {config.morningBrief ? (
        <MorningBrief
          summary={config.morningBrief.summary}
          cta={config.morningBrief.cta}
          onAction={() => navigate('/attendance')}
        />
      ) : null}

      <DashboardSection title="Today's Classes" badgeText={`${counts.recorded} of ${counts.all} Recorded`}>
        <div className="teacher-classes-wrapper">
          <div className="teacher-classes-toolbar">
            <div className="teacher-classes-tabs" role="tablist" aria-label="Filter classes by status">
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'all'}
                className={`teacher-classes-tab ${filter === 'all' ? 'active' : ''}`}
                onClick={() => setFilter('all')}
              >
                All Classes <span className="tab-pill">{counts.all}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'pending'}
                className={`teacher-classes-tab ${filter === 'pending' ? 'active' : ''}`}
                onClick={() => setFilter('pending')}
              >
                Pending <span className="tab-pill warning-pill">{counts.pending}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={filter === 'recorded'}
                className={`teacher-classes-tab ${filter === 'recorded' ? 'active' : ''}`}
                onClick={() => setFilter('recorded')}
              >
                Recorded <span className="tab-pill success-pill">{counts.recorded}</span>
              </button>
            </div>

            <div className="teacher-classes-search">
              <Search size={14} />
              <input
                type="search"
                placeholder="Find class or section..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Find class"
              />
              {query ? (
                <button
                  type="button"
                  className="search-clear-btn"
                  onClick={() => setQuery('')}
                  aria-label="Clear filter"
                >
                  <X size={12} />
                </button>
              ) : null}
            </div>
          </div>

          {renderTeacherClasses(sortedClasses, filteredClasses, navigate, today)}
        </div>
      </DashboardSection>

      <div className="dashboard-grid">
        <DashboardSection title="Needs Attention">
          <AttentionList items={config.attention} onNavigate={navigate} />
        </DashboardSection>

        <DashboardSection title="Quick Actions">
          <QuickActions actions={config.quickActions} navigate={navigate} />
        </DashboardSection>
      </div>
    </section>
  )
}

function PageHeader({ user, title, academicYear }: Readonly<{ user: SessionUser; title: string; academicYear?: string | null }>) {
  const firstName = user.name.split(' ')[0]
  const greetingName = academicYear !== undefined ? user.name : firstName
  const [dateContext] = useState(() => {
    const now = new Date()
    const timeZone = effectiveSchoolTimezone(user.schoolTimezone)
    const hour = Number(new Intl.DateTimeFormat('en', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now))
    return {
      hour,
      formatted: formatInSchoolTimezone(now, timeZone, 'en-PK', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    }
  })
  let greeting = 'Good Evening'
  if (dateContext.hour < 12) {
    greeting = 'Good Morning'
  } else if (dateContext.hour < 17) {
    greeting = 'Good Afternoon'
  }

  const academicYearValue = academicYear?.trim() ?? ''
  const academicYearRange = /^(\d{4})-(\d{4})$/.exec(academicYearValue)
  let academicYearLabel = 'Academic year unavailable'
  if (academicYearRange) {
    academicYearLabel = `Academic Year ${academicYearRange[1]} – ${academicYearRange[2].slice(-2)}`
  } else if (academicYearValue) {
    academicYearLabel = `Academic Year ${academicYearValue}`
  }

  const upperTitle = title.toUpperCase()
  let badgeLabel = 'EXECUTIVE DASHBOARD'
  if (upperTitle.includes('FINANCE')) {
    badgeLabel = 'FINANCE DASHBOARD'
  } else if (upperTitle.includes('TEACHER')) {
    badgeLabel = 'TEACHER DASHBOARD'
  }

  return (
    <div className="hero-panel">
      <div className="hero-left">
        <span className="hero-badge">{badgeLabel}</span>
        <h1>{greeting}, <span className="hero-greeting-name">{greetingName}</span> <span aria-hidden="true">👋</span></h1>
        <p>Here&apos;s what&apos;s happening at {user.schoolName} today.</p>
      </div>

      <div className="hero-right">
        <div className="hero-meta">
          <div className="meta-pill muted-pill">
            <CalendarDays size={14} />
            <span>{dateContext.formatted}</span>
          </div>
          {academicYear !== undefined ? (
            <div className="meta-pill academic-year-pill">
              <BookOpenText size={14} />
              <span>{academicYearLabel}</span>
            </div>
          ) : (
            <div className="meta-pill">
              <Building2 size={14} />
              <span>{user.schoolName}</span>
            </div>
          )}
        </div>
        <div className="hero-illustration-wrap" aria-hidden="true">
          <img className="school-building-image" src={schoolBuildingIllustration} alt="" />
        </div>
      </div>
    </div>
  )
}

function DashboardHeader({ user, title, academicYear }: Readonly<{ user: SessionUser; title: string; academicYear?: string | null }>) {
  return <PageHeader user={user} title={title} academicYear={academicYear} />
}

function DashboardKpiGrid({ stats }: Readonly<{ stats: StatItem[] }>) {
  if (stats.length === 7) {
    return (
      <div className="stats-kpi-container">
        <div className="stats-kpi-row stats-kpi-row-3">
          {stats.slice(0, 3).map((stat) => (
            <StatCard key={stat.label} stat={stat} />
          ))}
        </div>
        <div className="stats-kpi-row stats-kpi-row-4">
          {stats.slice(3).map((stat) => (
            <StatCard key={stat.label} stat={stat} />
          ))}
        </div>
      </div>
    )
  }

  if (stats.length === 6) {
    return (
      <div className="stats-kpi-container">
        <div className="stats-kpi-row stats-kpi-row-3">
          {stats.slice(0, 3).map((stat) => (
            <StatCard key={stat.label} stat={stat} />
          ))}
        </div>
        <div className="stats-kpi-row stats-kpi-row-3">
          {stats.slice(3).map((stat) => (
            <StatCard key={stat.label} stat={stat} />
          ))}
        </div>
      </div>
    )
  }

  if (stats.length === 5) {
    return (
      <div className="stats-kpi-container">
        <div className="stats-kpi-row stats-kpi-row-5">
          {stats.map((stat) => (
            <StatCard key={stat.label} stat={stat} />
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="stats-kpi-container">
      <div className="stats-kpi-row stats-kpi-row-4">
        {stats.map((stat) => (
          <StatCard key={stat.label} stat={stat} />
        ))}
      </div>
    </div>
  )
}

function getMetricAccent(rawLabel: string): string {
  const label = rawLabel.toLowerCase()
  if (label.includes('student')) {
    return 'students'
  }
  if (label.includes('alert')) {
    return 'alerts'
  }
  if (label.includes('attendance') || label === 'present') {
    return 'attendance'
  }
  if (label.includes('collected')) {
    return 'collected'
  }
  if (label.includes('outstanding')) {
    return 'outstanding'
  }
  if (label.includes('overdue') || label === 'absent') {
    return 'overdue'
  }
  if (label.includes('teacher')) {
    return 'teachers'
  }
  if (label.includes('communication') || label.includes('reminder')) {
    return 'communications'
  }
  return 'default'
}

function MetricCard({ stat }: Readonly<{ stat: StatItem }>) {
  const Icon = stat.icon
  const accent = getMetricAccent(stat.label)

  return (
    <article className={`stat-card ${stat.tone} metric-${accent}`}>
      <div className="stat-card-header">
        <span className="stat-label">{stat.label}</span>
        <span className="stat-icon-box">
          <Icon size={18} strokeWidth={2.2} />
        </span>
      </div>
      <div className="stat-card-body">
        <strong className="stat-value">{stat.value}</strong>
        {stat.subLabel ? <small className="stat-sublabel">{stat.subLabel}</small> : null}
      </div>
      {stat.trendLabel ? (
        <span className="stat-trend">
          <TrendingUp size={12} />
          {stat.trendLabel}
        </span>
      ) : null}
    </article>
  )
}

function StatCard({ stat }: Readonly<{ stat: StatItem }>) {
  return <MetricCard stat={stat} />
}

function MorningBrief({ summary, cta, onAction }: Readonly<{ summary: string; cta: string; onAction?: () => void }>) {
  return (
    <div className="morning-brief">
      <div className="brief-ai-avatar">
        <Sparkles size={22} />
      </div>
      <div className="brief-center-content">
        <h3 className="brief-title">AI Morning Brief ✨</h3>
        <p className="brief-summary">{summary}</p>
      </div>
      <div className="brief-right-actions">
        <span className="brief-badge">Powered by CAMVIA AI</span>
        <button type="button" className="brief-cta-btn" onClick={onAction}>
          <span>{cta}</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </div>
  )
}

function getSectionCardDefaultIcon(title: string): ReactNode {
  const lower = title.toLowerCase()
  if (lower.includes('attention')) {
    return <AlertTriangle size={18} className="panel-title-icon text-amber" />
  }
  if (lower.includes('quick')) {
    return <Zap size={18} className="panel-title-icon text-blue" />
  }
  if (lower.includes('attendance') || lower.includes('trend') || lower.includes('collection')) {
    return <TrendingUp size={18} className="panel-title-icon text-blue" />
  }
  if (lower.includes('classes')) {
    return <BookCheck size={18} className="panel-title-icon text-blue" />
  }
  return null
}

function SectionCard({
  title,
  icon,
  badgeText = 'Updated',
  children,
}: Readonly<{
  title: string
  icon?: ReactNode
  badgeText?: string
  children: ReactNode
}>) {
  const renderedIcon = icon ?? getSectionCardDefaultIcon(title)

  return (
    <section className="panel-card">
      <div className="panel-header">
        <div className="panel-title-group">
          {renderedIcon}
          <h3>{title}</h3>
        </div>
        {badgeText ? <span className="status-pill updated-pill">{badgeText}</span> : null}
      </div>
      {children}
    </section>
  )
}

function DashboardSection({
  title,
  icon,
  badgeText = 'Updated',
  children,
}: Readonly<{
  title: string
  icon?: ReactNode
  badgeText?: string
  children: ReactNode
}>) {
  return (
    <SectionCard title={title} icon={icon} badgeText={badgeText}>
      {children}
    </SectionCard>
  )
}

function AttentionItemCard({ item, onNavigate }: Readonly<{ item: AttentionItem; onNavigate?: (path: string) => void }>) {
  return (
    <li className={`attention-row attention-${item.level.toLowerCase()}`} key={`${item.level}-${item.title}`}>
      <div className="attention-copy">
        <span className={`severity-chip severity-${item.level.toLowerCase()}`}>{item.level}</span>
        <div className="attention-text">
          <strong>{item.title}</strong>
          <p>{item.detail}</p>
        </div>
      </div>
      <div className="attention-actions">
        <button
          type="button"
          className="attention-action-btn"
          onClick={() => item.path && onNavigate?.(item.path)}
        >
          <span>{item.cta || 'View Student'}</span>
          <ArrowRight size={14} />
        </button>
      </div>
    </li>
  )
}

function AttentionList({ items, onNavigate }: Readonly<{ items: AttentionItem[]; onNavigate?: (path: string) => void }>) {
  if (!items.length) {
    return (
      <div className="executive-no-attention">
        <span className="executive-empty-icon"><CheckCircle2 size={16} /></span>
        <span>No items need follow-up right now.</span>
      </div>
    )
  }
  return (
    <ul className="list-stack">
      {items.map((item) => (
        <AttentionItemCard key={`${item.level}-${item.title}`} item={item} onNavigate={onNavigate} />
      ))}
    </ul>
  )
}

function getQuickActionTone(rawLabel: string): string {
  const label = rawLabel.toLowerCase()
  if (label.includes('alert')) return 'alerts'
  if (label.includes('attendance')) return 'attendance'
  if (label.includes('student') || label.includes('user')) return 'students'
  if (label.includes('fee') || label.includes('collection')) return 'finance'
  return 'communication'
}

function QuickActionCard({ action, navigate }: Readonly<{ action: QuickAction; navigate: (path: string) => void }>) {
  const Icon = action.icon
  const tone = getQuickActionTone(action.label)

  return (
    <button key={action.label} type="button" className={`action-chip action-${tone}`} onClick={() => navigate(action.path)}>
      <span className="quick-action-icon">
        <Icon size={18} strokeWidth={2.2} />
      </span>
      <span className="quick-action-copy">
        <strong>{action.label}</strong>
        <small>{action.description}</small>
      </span>
      <ChevronRight size={16} className="quick-action-chevron" />
    </button>
  )
}

function QuickActions({ actions, navigate }: Readonly<{ actions: QuickAction[]; navigate: (path: string) => void }>) {
  return (
    <div className="action-list">
      {actions.map((action) => (
        <QuickActionCard key={action.label} action={action} navigate={navigate} />
      ))}
    </div>
  )
}

function SimpleTrendChart({
  data,
  emptyMessage = 'Trend data will appear after attendance has been recorded.',
}: Readonly<{
  data: TrendPoint[]
  emptyMessage?: string
}>) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null)

  if (!data.length) {
    return (
      <div className="chart-empty-state">
        <TrendingUp size={24} className="chart-empty-icon" />
        <p className="student-muted">{emptyMessage}</p>
      </div>
    )
  }

  const width = 800
  const height = 240
  const left = 52
  const right = 18
  const top = 16
  const bottom = 30
  const plotWidth = width - left - right
  const plotHeight = height - top - bottom
  const maxValue = Math.max(...data.map((point) => point.value), 1)
  const slotWidth = plotWidth / Math.max(data.length, 1)
  const barWidth = Math.min(44, Math.max(12, slotWidth * 0.56))
  const activePoint = activeIndex !== null ? data[activeIndex] ?? null : null
  const activeSlotCenterX = activeIndex !== null ? left + slotWidth * (activeIndex + 0.5) : 0
  const activeBarHeight = activePoint ? (Math.max(0, activePoint.value) / maxValue) * plotHeight : 0
  const activeBarY = top + plotHeight - activeBarHeight
  const activeLeftPct = Math.min(84, Math.max(16, (activeSlotCenterX / width) * 100))
  const activeTopPct = Math.max(6, Math.min(72, (activeBarY / height) * 100))
  const placeBelowTop = activeBarY / height < 0.42

  return (
    <div className="attendance-chart-wrap">
      {activePoint ? (
        <output
          className="attendance-chart-tooltip"
          style={{
            left: `${activeLeftPct}%`,
            top: `${activeTopPct}%`,
            transform: placeBelowTop ? 'translate(-50%, 8px)' : 'translate(-50%, calc(-100% - 8px))',
          }}
        >
          <strong>{activePoint.day}</strong>
          <span>{activePoint.value.toLocaleString()}</span>
        </output>
      ) : null}
      <svg
        className="attendance-chart"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="Trend column chart"
      >
        {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
          const y = top + (1 - ratio) * plotHeight
          const tickVal = Math.round(maxValue * ratio)
          return (
            <g key={ratio}>
              <line
                className={ratio === 0 ? 'attendance-chart-baseline' : 'attendance-chart-gridline'}
                x1={left}
                y1={y}
                x2={width - right}
                y2={y}
              />
              <text x={left - 10} y={y + 4} textAnchor="end">{tickVal.toLocaleString()}</text>
            </g>
          )
        })}
        {data.map((point, index) => {
          const slotCenterX = left + slotWidth * (index + 0.5)
          const barX = slotCenterX - barWidth / 2
          const barHeight = Math.max(0, point.value / maxValue) * plotHeight
          const barY = top + plotHeight - barHeight
          const barPath = buildTopRoundedBarPath(barX, barY, barWidth, barHeight, 4)
          const isActive = activeIndex === index
          return (
            <g
              key={point.day}
              className={`attendance-chart-column-group${isActive ? ' is-active' : ''}`}
              onMouseEnter={() => setActiveIndex(index)}
              onMouseLeave={() => setActiveIndex(null)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              onTouchStart={() => setActiveIndex(index)}
              tabIndex={0}
              role="button"
              aria-label={`${point.day}: ${point.value.toLocaleString()}`}
            >
              <rect
                className="attendance-chart-column-hit"
                x={barX - 4}
                y={top}
                width={barWidth + 8}
                height={plotHeight}
              />
              {barPath ? <path className="attendance-chart-column" d={barPath} style={{ fill: '#3B82F6' }} /> : null}
              <text className="attendance-chart-day" x={slotCenterX} y={height - 8} textAnchor="middle">
                {point.day}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function getMyClassesAttendanceStatus(loading: boolean, error: string, hasSession: boolean): string {
  if (loading) return 'Loading…'
  if (error) return 'Unavailable'
  if (hasSession) return 'Recorded today'
  return 'Not marked yet'
}

function MyClassesPage({
  user,
  students,
  attendance,
  attendanceLoading,
  attendanceError,
  onRetry,
}: Readonly<{
  user: SessionUser
  students: Student[]
  attendance: AttendanceState
  attendanceLoading: boolean
  attendanceError: string
  onRetry: () => void
}>) {
  const navigate = useNavigate()
  const subjectAssignments = (user.subjectAssignments ?? []).filter((assignment) => assignment.active)
  const classes = user.teacherAssignments
    .filter((assignment) => assignment.active)
    .map((assignment) => ({
      id: getAttendanceClassId(assignment.class_name, assignment.section, assignment.campus_id),
      schoolId: assignment.school_id,
      campusId: assignment.campus_id,
      className: assignment.class_name,
      section: assignment.section,
      students: students.filter((student) =>
        student.schoolId === assignment.school_id &&
        student.campusId === assignment.campus_id &&
        student.className === assignment.class_name &&
        student.section === assignment.section,
      ),
    }))
    .sort((a, b) => {
      const classDiff = a.className.localeCompare(b.className, undefined, { numeric: true, sensitivity: 'base' })
      return classDiff !== 0
        ? classDiff
        : a.section.localeCompare(b.section, undefined, { numeric: true, sensitivity: 'base' })
    })

  const today = schoolDateKey(user.schoolTimezone)

  return (
    <section className="dashboard-page">
      <div className="panel-header flex-header">
        <div>
          <h1>My Classes</h1>
          <p className="student-muted">Authorized class schedules and assigned teaching sections.</p>
        </div>
        {classes.length || subjectAssignments.length ? (
          <span className="badge-soft">{classes.length} class teacher · {subjectAssignments.length} subject {subjectAssignments.length === 1 ? 'assignment' : 'assignments'}</span>
        ) : null}
      </div>

      {attendanceError ? <div className="attendance-empty-notice" role="alert">{attendanceError} <button type="button" className="student-link" onClick={onRetry}>Try again</button></div> : null}
      {classes.length ? (
        <div className="teacher-classes-grid">
          {classes.map((attendanceClass) => {
            const hasSession = Boolean(getSessionForClass(attendance, today, attendanceClass))
            const statusText = getMyClassesAttendanceStatus(attendanceLoading, attendanceError, hasSession)

            return (
              <article key={attendanceClass.id} className={`teacher-class-card ${hasSession ? 'is-recorded' : 'is-pending'}`}>
                <div className="teacher-class-card-top">
                  <div className="teacher-class-badge-row">
                    <span className="teacher-class-code">{attendanceClass.className}-{attendanceClass.section}</span>
                    <span className={`status-pill ${hasSession ? 'success' : 'pending'}`}>
                      {hasSession ? <CheckCircle2 size={12} /> : null}
                      {statusText}
                    </span>
                  </div>
                  <h4 className="teacher-class-label">Class {attendanceClass.className}, Section {attendanceClass.section}</h4>
                </div>

                <div className="teacher-class-meta">
                  <span className="teacher-class-meta-item">
                    <Users size={13} />
                    <span>{attendanceClass.students.length} students</span>
                  </span>
                  <span className="teacher-class-meta-item">
                    <CalendarDays size={13} />
                    <span>Daily session</span>
                  </span>
                </div>

                <div className="teacher-class-action">
                  <button
                    type="button"
                    className={hasSession ? 'secondary-button small-button' : 'primary-button small-button'}
                    disabled={attendanceLoading || Boolean(attendanceError)}
                    onClick={() => navigate(`/attendance/take/${encodeURIComponent(attendanceClass.id)}?date=${today}`)}
                  >
                    {hasSession ? (
                      <>
                        <span>Review Attendance</span>
                        <ArrowRight size={13} />
                      </>
                    ) : (
                      <>
                        <ClipboardCheck size={13} />
                        <span>Open Attendance</span>
                      </>
                    )}
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      ) : !subjectAssignments.length ? (
        <div className="empty-state-card">
          <div className="empty-icon"><BookOpenText size={22} /></div>
          <h1>No assigned classes</h1>
          <p>Class assignments will appear here once your schedule is active.</p>
        </div>
      ) : null}
      {subjectAssignments.length ? <div className="teacher-scope-editor"><h2>Subjects I teach</h2><div className="teacher-classes-grid">{subjectAssignments.map((assignment) => <article className="teacher-class-card" key={assignment.id}><span className="teacher-class-code">{assignment.class_name}-{assignment.section}</span><h4 className="teacher-class-label">{assignment.subject_name}</h4><p>Class {assignment.class_name}, Section {assignment.section}</p></article>)}</div></div> : null}
    </section>
  )
}

export default App
