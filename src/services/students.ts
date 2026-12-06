import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { mapConcurrent } from './mapConcurrent'
import { mutationConfirmationError, runMutation, verifyMutationSession } from './mutations'
import type { NewStudent, Student } from '../studentData'
import { compareClassNames, compareNaturalText } from '../utils/sortOrder'
import {
  evaluateCsvDuplicates,
  type DuplicateMatch,
  type CsvSkippedRow,
  type StudentCandidate,
} from '../utils/studentDuplicates'
import {
  buildStudentRosterSearchFilter,
  defaultStudentRosterQuery,
  parseStudentRosterQuery,
  type StudentRosterQueryInput,
} from './studentRoster'
import { fetchStudentProfilePhotos, studentProfilePhotoErrorMessage } from './studentPhotos'

const client = supabase as any
const pageSize = 1000
const studentPageFetchConcurrency = 3
const relationBatchSize = 100

type StudentRow = {
  id: string
  student_code: string
  first_name: string
  last_name: string
  class_name: string
  section: string
  roll_number: string | null
  date_of_birth: string | null
  gender: string | null
  status: string
  organization_id: string
  school_id: string
  campus_id: string
}

type StudentRosterPhotoRow = {
  student_id: string
  photo: string
}

export async function fetchStudentCampusOptions(scope: {
  organizationId: string
  schoolId: string
}): Promise<StudentCampusOption[]> {
  if (!scope.organizationId || !scope.schoolId) {
    throw new Error('A verified organization and school scope are required to load campus filters.')
  }
  const db = requireSupabase()
  const { data, error } = await db
    .from('campuses')
    .select('id, name')
    .eq('organization_id', scope.organizationId)
    .eq('school_id', scope.schoolId)
    .order('name')
  if (error) throw error
  return (data ?? []) as StudentCampusOption[]
}

type SchoolRow = {
  id: string
  name: string
}

type CampusRow = {
  id: string
  name: string
}

type GuardianRow = {
  id: string
  first_name: string
  last_name: string
  phone: string | null
  email: string | null
}

type StudentGuardianRow = {
  student_id: string
  guardian_id: string
  relationship: string | null
  is_primary: boolean
}

export type TeacherAssignment = {
  id: string
  user_id: string
  school_id: string
  campus_id: string
  class_name: string
  section: string
  active: boolean
}

export type StudentCampusOption = Pick<CampusRow, 'id' | 'name'>

export type StudentCreationOptions = {
  campuses: StudentCampusOption[]
  teacherScopes: TeacherAssignment[]
}

export type StudentRosterPage = {
  students: Student[]
  page: number
  pageSize: number | 'all'
  total: number
  totalPages: number
  photoError: string | null
}

function requireSupabase() {
  if (!isSupabaseConfigured || !client) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  }
  return client
}

function mapStudentStatus(status: string): Student['status'] {
  const normalized = status.toUpperCase()
  if (normalized === 'ACTIVE') return 'Active'
  if (normalized === 'ARCHIVED') return 'Archived'
  if (normalized === 'ALUMNI') return 'Graduated'
  return 'Inactive'
}

function mapStudent(
  row: StudentRow,
  guardian: GuardianRow | undefined,
  relationship: string | null,
  schoolName: string,
  campusName: string,
): Student {
  return {
    id: row.id,
    studentId: row.student_code,
    firstName: row.first_name,
    lastName: row.last_name,
    className: row.class_name,
    section: row.section,
    rollNumber: row.roll_number ?? '',
    dateOfBirth: row.date_of_birth ?? '',
    gender: row.gender ?? '',
    school: schoolName,
    organizationId: row.organization_id,
    schoolId: row.school_id,
    campusId: row.campus_id,
    status: mapStudentStatus(row.status),
    campus: campusName,
    guardian: {
      id: guardian?.id,
      name: guardian ? `${guardian.first_name} ${guardian.last_name}`.trim() : '',
      phone: guardian?.phone ?? '',
      email: guardian?.email ?? '',
      relationship: relationship ?? undefined,
    },
    activity: [],
  }
}

const schoolNameCache = new Map<string, string>()
const campusNameCache = new Map<string, string>()

async function mapRows(rows: StudentRow[], includeRelatedData = true): Promise<Student[]> {
  if (rows.length === 0) return []
  if (!includeRelatedData) {
    return rows.map((row) => mapStudent(row, undefined, null, '', ''))
  }

  const db = requireSupabase()
  const studentIds = rows.map((row) => row.id)
  const uncachedSchoolIds = [...new Set(rows.map((row) => row.school_id))].filter((id) => !schoolNameCache.has(id))
  const uncachedCampusIds = [...new Set(rows.map((row) => row.campus_id))].filter((id) => !campusNameCache.has(id))

  const [linksResult, schoolsResult, campusesResult] = await Promise.all([
    db.from('student_guardians')
      .select('student_id, guardian_id, relationship, is_primary')
      .in('student_id', studentIds),
    uncachedSchoolIds.length
      ? db.from('schools').select('id, name').in('id', uncachedSchoolIds)
      : Promise.resolve({ data: [], error: null }),
    uncachedCampusIds.length
      ? db.from('campuses').select('id, name').in('id', uncachedCampusIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  if (linksResult.error) throw linksResult.error
  if (schoolsResult.error) throw schoolsResult.error
  if (campusesResult.error) throw campusesResult.error

  for (const school of (schoolsResult.data ?? []) as SchoolRow[]) {
    schoolNameCache.set(school.id, school.name)
  }
  for (const campus of (campusesResult.data ?? []) as CampusRow[]) {
    campusNameCache.set(campus.id, campus.name)
  }

  const links = (linksResult.data ?? []) as StudentGuardianRow[]
  const linkedGuardianIds = [...new Set(links.map((link) => link.guardian_id))]

  let guardians: GuardianRow[] = []
  if (linkedGuardianIds.length > 0) {
    const guardianIdBatches = Array.from({ length: Math.ceil(linkedGuardianIds.length / relationBatchSize) }, (_, index) =>
      linkedGuardianIds.slice(index * relationBatchSize, (index + 1) * relationBatchSize),
    )
    const guardianResults = await mapConcurrent(guardianIdBatches, async (ids) => {
      const { data, error } = await db
        .from('guardians')
        .select('id, first_name, last_name, phone, email')
        .in('id', ids)
        .is('deleted_at', null)
        .is('archived_at', null)
      if (error) throw error
      return (data ?? []) as GuardianRow[]
    })
    guardians = guardianResults.flat()
  }

  const guardianById = new Map<string, GuardianRow>(
    guardians.map((guardian) => [guardian.id, guardian]),
  )
  const primaryGuardianByStudent = new Map<string, { guardian: GuardianRow; relationship: string | null }>()
  for (const link of links) {
    const guardian = guardianById.get(link.guardian_id)
    if (guardian && (link.is_primary || !primaryGuardianByStudent.has(link.student_id))) {
      primaryGuardianByStudent.set(link.student_id, { guardian, relationship: link.relationship })
    }
  }

  return rows.map((row) => {
    const primary = primaryGuardianByStudent.get(row.id)
    return mapStudent(
      row,
      primary?.guardian,
      primary?.relationship ?? null,
      schoolNameCache.get(row.school_id) ?? '',
      campusNameCache.get(row.campus_id) ?? '',
    )
  })
}

export async function fetchStudents(scope: {
  organizationId: string | null
  schoolId: string | null
}): Promise<Student[]> {
  const db = requireSupabase()
  const rows: StudentRow[] = []
  const fetchPage = async (offset: number): Promise<StudentRow[]> => {
    let query = db
      .from('students')
      .select('id, student_code, first_name, last_name, class_name, section, roll_number, date_of_birth, gender, status, organization_id, school_id, campus_id')
      .is('deleted_at', null)
      .is('archived_at', null)
      .neq('status', 'ARCHIVED')
      .order('last_name')
      .order('first_name')
      .order('id')

    if (scope.organizationId) query = query.eq('organization_id', scope.organizationId)
    if (scope.schoolId) query = query.eq('school_id', scope.schoolId)

    const { data, error } = await query.range(offset, offset + pageSize - 1)

    if (error) throw error
    return (data ?? []) as StudentRow[]
  }

  for (let offset = 0; ; offset += studentPageFetchConcurrency * pageSize) {
    const offsets = Array.from(
      { length: studentPageFetchConcurrency },
      (_, index) => offset + index * pageSize,
    )
    const pages = await mapConcurrent(offsets, fetchPage, studentPageFetchConcurrency)
    for (const page of pages) {
      rows.push(...page)
    }
    if (pages.some((page) => page.length < pageSize)) break
  }

  const rowBatches: StudentRow[][] = []
  for (let start = 0; start < rows.length; start += relationBatchSize) {
    rowBatches.push(rows.slice(start, start + relationBatchSize))
  }
  const mappedBatches = await mapConcurrent(rowBatches, mapRows)
  return mappedBatches.flat()
}

export async function fetchStudentRosterPage(
  scope: { organizationId: string; schoolId: string; campusId?: string | null },
  input: StudentRosterQueryInput,
): Promise<StudentRosterPage> {
  if (!scope.organizationId || !scope.schoolId) {
    throw new Error('A verified organization and school scope are required to load the student directory.')
  }
  const queryOptions = parseStudentRosterQuery({ ...defaultStudentRosterQuery, ...input })
  if (!queryOptions) throw new Error('Invalid student roster query.')

  const db = requireSupabase()
  let query = db
    .from('students')
    .select('id, student_code, first_name, last_name, class_name, section, roll_number, date_of_birth, gender, status, organization_id, school_id, campus_id', { count: 'exact' })
    .eq('organization_id', scope.organizationId)
    .eq('school_id', scope.schoolId)
    .is('deleted_at', null)
    .is('archived_at', null)
    .neq('status', 'ARCHIVED')

  if (scope.campusId) query = query.eq('campus_id', scope.campusId)
  if (queryOptions.campusId) query = query.eq('campus_id', queryOptions.campusId)
  if (queryOptions.search) query = query.or(buildStudentRosterSearchFilter(queryOptions.search))
  if (queryOptions.className) query = query.eq('class_name', queryOptions.className)
  if (queryOptions.section) query = query.eq('section', queryOptions.section)
  if (queryOptions.gender) query = query.eq('gender', queryOptions.gender)
  if (queryOptions.status) query = query.eq('status', queryOptions.status)

  const ascending = queryOptions.direction === 'asc'
  const sortColumns = {
    directory: ['class_name', 'section', 'student_code', 'first_name', 'last_name'],
    name: ['last_name', 'first_name'],
    studentId: ['student_code'],
    className: ['class_name'],
    section: ['section'],
    status: ['status'],
  } as const
  for (const column of sortColumns[queryOptions.sort]) query = query.order(column, { ascending })
  query = query.order('id', { ascending })

  let studentRows: StudentRow[] = []
  let count: number | null = null

  if (queryOptions.pageSize === 'all') {
    const batchSize = 1000
    for (let offset = 0; ; offset += batchSize) {
      const { data, count: batchCount, error } = await query.range(offset, offset + batchSize - 1)
      if (error) throw error
      if (count === null && typeof batchCount === 'number') count = batchCount
      const rows = (data ?? []) as StudentRow[]
      studentRows.push(...rows)
      if (rows.length < batchSize) break
    }
  } else {
    const start = (queryOptions.page - 1) * queryOptions.pageSize
    const end = start + queryOptions.pageSize - 1
    const { data, count: pageCount, error } = await query.range(start, end)
    if (error) throw error
    count = pageCount
    studentRows = (data ?? []) as StudentRow[]
  }

  if (typeof count !== 'number') throw new Error('Student roster total was not returned.')
  const photoByStudentId = new Map<string, string>()
  let photoError: string | null = null
  if (studentRows.length > 0) {
    try {
      const profilePhotos = await fetchStudentProfilePhotos(studentRows.map((student) => student.id))
      for (const [studentId, photo] of profilePhotos) {
        photoByStudentId.set(studentId, photo)
      }
    } catch (error) {
      console.error('[Supabase] Student roster profile photos request failed:', error)
      photoError = studentProfilePhotoErrorMessage(
        error,
        'Student profile pictures could not be loaded. The roster is available; retry after checking the connection.',
      )
    }

    const studentIds = studentRows.map((student) => student.id)
    const rpcChunkSize = 50
    const rpcChunks: string[][] = []
    for (let i = 0; i < studentIds.length; i += rpcChunkSize) {
      rpcChunks.push(studentIds.slice(i, i + rpcChunkSize))
    }

    const cardPhotoResults = await Promise.all(
      rpcChunks.map((chunk) => db.rpc('get_student_roster_photos', { target_student_ids: chunk })),
    )
    const cardPhotosError = cardPhotoResults.find((result) => result.error)?.error ?? null
    if (cardPhotosError) {
      if (import.meta.env.DEV) {
        console.error('[Supabase] Student ID card photo request failed:', cardPhotosError)
      }
      if (!photoError) {
        const errorCode = typeof cardPhotosError === 'object' && cardPhotosError !== null && 'code' in cardPhotosError
          ? String(cardPhotosError.code)
          : ''
        photoError = errorCode === 'PGRST202' || errorCode === '42883'
          ? 'Student ID card photos need migration 092_student_roster_photos.sql. The roster is available with initials until it is applied.'
          : 'Student ID card photos could not be loaded. The roster is available with initials; refresh to try again.'
      }
    } else {
      for (const result of cardPhotoResults) {
        for (const { student_id: studentId, photo } of (result.data ?? []) as StudentRosterPhotoRow[]) {
          if (!photoByStudentId.has(studentId)) photoByStudentId.set(studentId, photo)
        }
      }
    }
  }

  const students = await mapRows(studentRows, false)
  return {
    students: students.map((student) => ({
      ...student,
      profilePhoto: photoByStudentId.get(student.id) ?? null,
    })),
    page: queryOptions.pageSize === 'all' ? 1 : queryOptions.page,
    pageSize: queryOptions.pageSize,
    total: count,
    totalPages: queryOptions.pageSize === 'all' ? 1 : Math.ceil(count / queryOptions.pageSize),
    photoError,
  }
}

export async function fetchStudentById(studentUuid: string): Promise<Student | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(studentUuid)) {
    return null
  }

  const db = requireSupabase()
  const { data, error } = await db
    .from('students')
    .select('id, student_code, first_name, last_name, class_name, section, roll_number, date_of_birth, gender, status, organization_id, school_id, campus_id')
    .eq('id', studentUuid)
    .is('deleted_at', null)
    .is('archived_at', null)
    .neq('status', 'ARCHIVED')
    .maybeSingle()

  if (error) throw error
  if (!data) return null
  const [student] = await mapRows([data as StudentRow])
  if (!student) return null
  try {
    const photos = await fetchStudentProfilePhotos([student.id])
    return { ...student, profilePhoto: photos.get(student.id) ?? null }
  } catch (photoLoadError) {
    console.error('[Supabase] Student profile photo request failed:', photoLoadError)
    return {
      ...student,
      profilePhoto: null,
      profilePhotoError: studentProfilePhotoErrorMessage(
        photoLoadError,
        'The student profile picture could not be loaded.',
      ),
    }
  }
}

export async function fetchTeacherAssignments(): Promise<TeacherAssignment[]> {
  const db = requireSupabase()
  const { data, error } = await db
    .from('teacher_class_assignments')
    .select('id, user_id, school_id, campus_id, class_name, section, active')
    .order('class_name')
    .order('section')

  if (error) throw error
  return ((data ?? []) as TeacherAssignment[]).sort((left, right) =>
    compareClassNames(left.class_name, right.class_name) ||
    compareNaturalText(left.section, right.section),
  )
}

export async function fetchSubjectAssignments(): Promise<Array<{ id: string; school_id: string; campus_id: string; class_name: string; section: string; subject_name: string; active: boolean }>> {
  const db = requireSupabase()
  const { data, error } = await db.from('teacher_subject_assignments')
    .select('id, school_id, campus_id, class_name, section, subject_name, active')
    .eq('active', true)
    .order('class_name')
    .order('section')
  if (error) throw error
  return data ?? []
}

export async function fetchStudentCreationOptions(
  role: 'admin' | 'teacher',
  schoolId: string | null,
  organizationId: string | null,
  assignments: TeacherAssignment[],
): Promise<StudentCreationOptions> {
  if (!schoolId || !organizationId) {
    throw new Error('Your account is not assigned to a school.')
  }

  const db = requireSupabase()
  const { data, error } = await db
    .from('campuses')
    .select('id, name, status')
    .eq('school_id', schoolId)
    .eq('organization_id', organizationId)
    .eq('status', 'ACTIVE')
    .order('name')

  if (error) throw error

  const schoolCampuses = (data ?? []) as Array<CampusRow & { status: string }>
  if (role === 'admin') {
    return { campuses: schoolCampuses, teacherScopes: [] }
  }

  const teacherScopes = assignments.filter((assignment) => assignment.active && assignment.school_id === schoolId)
  const allowedCampusIds = new Set(teacherScopes.map((assignment) => assignment.campus_id))
  return {
    campuses: schoolCampuses.filter((campus) => allowedCampusIds.has(campus.id)),
    teacherScopes,
  }
}

export async function createStudentRecord(
  student: NewStudent,
  campusId: string,
): Promise<Student> {
  const db = requireSupabase()
  const guardianName = student.guardian.name.trim().split(/\s+/)
  const hasGuardian = Boolean(student.guardian.name.trim() || student.guardian.phone.trim() || student.guardian.email.trim())
  if (hasGuardian && !student.guardian.name.trim()) {
    throw new Error('Enter the guardian name when adding guardian contact details.')
  }
  const data = await runMutation('create_student', student.studentId, () => db.rpc('create_student', {
    target_campus_id: campusId,
    target_student_code: student.studentId.trim(),
    target_first_name: student.firstName.trim(),
    target_last_name: student.lastName.trim(),
    target_class_name: student.className.trim(),
    target_section: student.section.trim(),
    target_roll_number: student.rollNumber.trim() || null,
    target_date_of_birth: student.dateOfBirth || null,
    target_gender: student.gender || null,
    target_guardian_first_name: hasGuardian ? guardianName[0] : null,
    target_guardian_last_name: hasGuardian ? guardianName.slice(1).join(' ') || guardianName[0] : null,
    target_guardian_phone: student.guardian.phone.trim() || null,
    target_guardian_email: student.guardian.email.trim() || null,
    target_guardian_relationship: student.guardian.relationship?.trim() || null,
  }))

  if (typeof data !== 'string') throw new Error('Student creation did not return a valid student ID.')

  const created = await fetchStudentById(data)
  if (!created) throw new Error('Student was created, but could not be loaded in your authorized scope.')
  return created
}

type StudentCsvDuplicateResult = {
  row_index: number
  is_duplicate: boolean
  rule?: CsvSkippedRow['rule']
  message?: string
}

function isStudentCsvDuplicateResult(value: unknown): value is StudentCsvDuplicateResult {
  if (typeof value !== 'object' || value === null) return false
  const result = value as Record<string, unknown>
  if (!Number.isInteger(result.row_index) || typeof result.is_duplicate !== 'boolean') return false
  if (!result.is_duplicate) return true
  return (
    (result.rule === 'student_id' || result.rule === 'roll_number' || result.rule === 'identity')
    && typeof result.message === 'string'
  )
}

async function fetchStudentCsvDuplicateResults(
  candidates: readonly StudentCandidate[],
): Promise<StudentCsvDuplicateResult[]> {
  if (candidates.length === 0) return []
  if (candidates.length > 1500) {
    throw new RangeError('A student CSV can contain at most 1,500 rows.')
  }

  const db = requireSupabase()
  const targetStudents = candidates.map((candidate) => ({
    student_code: candidate.studentId.trim(),
    first_name: candidate.firstName.trim(),
    last_name: candidate.lastName.trim(),
    class_name: candidate.className.trim(),
    section: candidate.section.trim(),
    roll_number: candidate.rollNumber?.trim() || null,
    date_of_birth: candidate.dateOfBirth || null,
  }))
  const { data, error } = await db.rpc('check_student_csv_duplicates', {
    target_students: targetStudents,
  })

  if (error) throw error
  if (
    !Array.isArray(data)
    || data.length !== candidates.length
    || data.some((result) => !isStudentCsvDuplicateResult(result))
  ) {
    throw new Error('The student duplicate check returned an incomplete or invalid response.')
  }

  const results = data as StudentCsvDuplicateResult[]
  const rowIndexes = new Set(results.map((result) => result.row_index))
  if (
    rowIndexes.size !== candidates.length
    || results.some((result) => result.row_index < 0 || result.row_index >= candidates.length)
  ) {
    throw new Error('The student duplicate check returned invalid row indexes.')
  }

  return results
}

export async function checkStudentDuplicateCandidate(
  candidate: StudentCandidate,
): Promise<DuplicateMatch> {
  const [result] = await fetchStudentCsvDuplicateResults([candidate])
  if (!result?.is_duplicate) return { isDuplicate: false }
  return {
    isDuplicate: true,
    rule: result.rule,
    message: result.message,
  }
}

export async function checkStudentCsvDuplicates(
  students: readonly NewStudent[],
): Promise<{ validRows: NewStudent[]; skippedRows: CsvSkippedRow[] }> {
  if (students.length === 0) return { validRows: [], skippedRows: [] }
  const candidates = students.map((student) => ({
    studentId: student.studentId,
    firstName: student.firstName,
    lastName: student.lastName,
    className: student.className,
    section: student.section,
    rollNumber: student.rollNumber,
    dateOfBirth: student.dateOfBirth,
  }))
  const results = await fetchStudentCsvDuplicateResults(candidates)

  const databaseSkippedRows = results.flatMap((result) => {
    if (!result.is_duplicate) return []
    const student = students[result.row_index]
    return [{
      rowNumber: result.row_index + 2,
      student,
      reason: result.message!,
      rule: result.rule!,
    }]
  })

  const { skippedRows: csvSkippedRows } = evaluateCsvDuplicates(students, [])
  const skippedByRow = new Map(databaseSkippedRows.map((skipped) => [skipped.rowNumber, skipped]))
  for (const skipped of csvSkippedRows) {
    if (!skippedByRow.has(skipped.rowNumber)) skippedByRow.set(skipped.rowNumber, skipped)
  }

  const skippedRows = [...skippedByRow.values()].sort((left, right) => left.rowNumber - right.rowNumber)
  const skippedRowNumbers = new Set(skippedRows.map((row) => row.rowNumber))
  return {
    validRows: students.filter((_, index) => !skippedRowNumbers.has(index + 2)),
    skippedRows,
  }
}

export type ImportBatchSummary = {
  totalParsedRows: number
  validRows: number
  rejectedRows: number
  selectedCampus: string
  createdCount: number
  firstSupabaseError: {
    code?: string
    message: string
    details?: unknown
    hint?: unknown
  } | null
  skippedDetails: CsvSkippedRow[]
}

type StudentBatchResult = {
  row_index: number
  success: boolean
  student_id?: string
  error_code?: string
  error_message?: string
}

function isStudentBatchResult(value: unknown): value is StudentBatchResult {
  if (typeof value !== 'object' || value === null) return false
  const result = value as Record<string, unknown>
  if (!Number.isInteger(result.row_index) || typeof result.success !== 'boolean') return false
  if (result.success) return typeof result.student_id === 'string'
  return typeof result.error_message === 'string'
    && (result.error_code === undefined || typeof result.error_code === 'string')
}

function getDuplicateRule(message: string): CsvSkippedRow['rule'] {
  if (/student id/i.test(message)) return 'student_id'
  if (/roll number/i.test(message)) return 'roll_number'
  return 'identity'
}

let batchImportRpcAvailable = true

function isMissingBatchImportRpc(error: { code?: unknown; message?: unknown }): boolean {
  const code = typeof error.code === 'string' ? error.code : ''
  const message = typeof error.message === 'string' ? error.message : ''
  return code === 'PGRST202'
    || code === '42883'
    || /Could not find the function public\.create_students_batch/i.test(message)
}

type BatchImportSupabaseError = {
  code?: string
  message: string
  details?: unknown
  hint?: unknown
}

type SingleStudentBatchOutcome = {
  ok: boolean
  error?: BatchImportSupabaseError
}

async function createSingleStudentFromBatchRow(
  db: any,
  campusId: string,
  student: NewStudent,
): Promise<SingleStudentBatchOutcome> {
  const guardianName = student.guardian.name.trim().split(/\s+/)
  const hasGuardian = Boolean(student.guardian.name.trim() || student.guardian.phone.trim() || student.guardian.email.trim())
  if (hasGuardian && !student.guardian.name.trim()) {
    return { ok: false, error: { message: 'Enter the guardian name when adding guardian contact details.' } }
  }
  const { error } = await db.rpc('create_student', {
    target_campus_id: campusId,
    target_student_code: student.studentId.trim(),
    target_first_name: student.firstName.trim(),
    target_last_name: student.lastName.trim(),
    target_class_name: student.className.trim(),
    target_section: student.section.trim(),
    target_roll_number: student.rollNumber.trim() || null,
    target_date_of_birth: student.dateOfBirth || null,
    target_gender: student.gender || null,
    target_guardian_first_name: hasGuardian ? guardianName[0] : null,
    target_guardian_last_name: hasGuardian ? guardianName.slice(1).join(' ') || guardianName[0] : null,
    target_guardian_phone: student.guardian.phone.trim() || null,
    target_guardian_email: student.guardian.email.trim() || null,
    target_guardian_relationship: student.guardian.relationship?.trim() || null,
  })
  if (!error) return { ok: true }
  return {
    ok: false,
    error: {
      code: typeof error.code === 'string' ? error.code : undefined,
      message: error.message || 'Unknown database error',
      details: error.details,
      hint: error.hint,
    },
  }
}

function toBatchFailureRows(
  batch: NewStudent[],
  sourceRowByStudent: Map<NewStudent, number>,
  message: string,
  rule: CsvSkippedRow['rule'],
): CsvSkippedRow[] {
  return batch.map((student) => ({
    rowNumber: sourceRowByStudent.get(student) ?? 0,
    student,
    reason: message,
    rule,
  }))
}

async function importBatchViaSingleStudentRpc(
  db: any,
  campusId: string,
  batch: NewStudent[],
  sourceRowByStudent: Map<NewStudent, number>,
): Promise<{
  createdCount: number
  failedRows: CsvSkippedRow[]
  firstError: BatchImportSupabaseError | null
}> {
  const singleResults = await mapConcurrent(
    batch,
    (student) => createSingleStudentFromBatchRow(db, campusId, student),
    5,
  )
  let createdCount = 0
  let firstError: BatchImportSupabaseError | null = null
  const failedRows: CsvSkippedRow[] = []
  singleResults.forEach((result, index) => {
    if (result.ok) {
      createdCount += 1
      return
    }
    const rowError = result.error ?? { message: 'Unknown database error' }
    firstError ??= rowError
    failedRows.push({
      rowNumber: sourceRowByStudent.get(batch[index]) ?? 0,
      student: batch[index],
      reason: rowError.message,
      rule: getDuplicateRule(rowError.message),
    })
  })
  return { createdCount, failedRows, firstError }
}

async function importSingleBatch(
  db: any,
  campusId: string,
  batch: NewStudent[],
  sourceRowByStudent: Map<NewStudent, number>,
): Promise<{
  createdCount: number
  failedRows: CsvSkippedRow[]
  firstError: BatchImportSupabaseError | null
}> {
  const targetStudents = batch.map((student) => {
    const guardianName = student.guardian.name.trim().split(/\s+/)
    const hasGuardian = Boolean(student.guardian.name.trim() || student.guardian.phone.trim() || student.guardian.email.trim())
    return {
      student_code: student.studentId.trim(),
      first_name: student.firstName.trim(),
      last_name: student.lastName.trim(),
      class_name: student.className.trim(),
      section: student.section.trim(),
      roll_number: student.rollNumber.trim() || null,
      date_of_birth: student.dateOfBirth || null,
      gender: student.gender || null,
      guardian_first_name: hasGuardian ? guardianName[0] : null,
      guardian_last_name: hasGuardian ? guardianName.slice(1).join(' ') || guardianName[0] : null,
      guardian_phone: student.guardian.phone.trim() || null,
      guardian_email: student.guardian.email.trim() || null,
      guardian_relationship: student.guardian.relationship?.trim() || null,
    }
  })

  if (!batchImportRpcAvailable) {
    return importBatchViaSingleStudentRpc(db, campusId, batch, sourceRowByStudent)
  }

  const { data, error } = await db.rpc('create_students_batch', {
    target_campus_id: campusId,
    target_students: targetStudents,
  })

  if (error) {
    if (isMissingBatchImportRpc(error)) {
      batchImportRpcAvailable = false
      return importBatchViaSingleStudentRpc(db, campusId, batch, sourceRowByStudent)
    }

    const batchError: BatchImportSupabaseError = {
      code: typeof error.code === 'string' ? error.code : undefined,
      message: error.message || 'Unknown database error',
      details: error.details,
      hint: error.hint,
    }
    return {
      createdCount: 0,
      failedRows: toBatchFailureRows(batch, sourceRowByStudent, batchError.message, getDuplicateRule(batchError.message)),
      firstError: batchError,
    }
  }

  if (!Array.isArray(data)) {
    const batchError: BatchImportSupabaseError = { message: 'The batch import RPC returned an invalid response.' }
    return {
      createdCount: 0,
      failedRows: toBatchFailureRows(batch, sourceRowByStudent, batchError.message, 'identity'),
      firstError: batchError,
    }
  }

  const batchResults = data.filter(isStudentBatchResult)
  const resultIndexes = new Set(batchResults.map((result) => result.row_index))
  if (
    batchResults.length !== batch.length
    || resultIndexes.size !== batch.length
    || batchResults.some((result) => result.row_index < 0 || result.row_index >= batch.length)
  ) {
    const batchError: BatchImportSupabaseError = { message: 'The batch import RPC returned an incomplete or invalid response.' }
    return {
      createdCount: 0,
      failedRows: toBatchFailureRows(batch, sourceRowByStudent, batchError.message, 'identity'),
      firstError: batchError,
    }
  }

  const resultByIndex = new Map(batchResults.map((result) => [result.row_index, result]))
  let createdCount = 0
  let firstError: BatchImportSupabaseError | null = null
  const failedRows: CsvSkippedRow[] = []
  batch.forEach((student, index) => {
    const result = resultByIndex.get(index)
    if (result?.success) {
      createdCount += 1
      return
    }
    const message = result?.error_message || 'The batch import did not return a result for this student.'
    const rowError: BatchImportSupabaseError = { code: result?.error_code, message }
    firstError ??= rowError
    failedRows.push({
      rowNumber: sourceRowByStudent.get(student) ?? 0,
      student,
      reason: message,
      rule: getDuplicateRule(message),
    })
  })

  return { createdCount, failedRows, firstError }
}

export async function importStudentsBatch(
  students: NewStudent[],
  campusId: string,
): Promise<ImportBatchSummary> {
  if (!campusId || typeof campusId !== 'string') {
    throw new Error('A valid campus must be selected before importing students.')
  }
  if (!Array.isArray(students) || students.length === 0) {
    throw new Error('No students provided for import.')
  }
  const MAX_IMPORT_ROWS = 1500
  if (students.length > MAX_IMPORT_ROWS) {
    throw new Error(`The import contains ${students.length} students, which exceeds the maximum limit of ${MAX_IMPORT_ROWS} students per import.`)
  }

  // Verify active session & role permission before mutating database
  await verifyMutationSession('import_students', campusId)
  const db = requireSupabase()
  const totalParsedRows = students.length

  const { validRows: nonDuplicateStudents, skippedRows } = await checkStudentCsvDuplicates(students)

  let firstSupabaseError: {
    code?: string
    message: string
    details?: unknown
    hint?: unknown
  } | null = null

  if (skippedRows.length > 0) {
    firstSupabaseError = {
      code: '23505',
      message: skippedRows[0].reason,
    }
  }

  const sourceRowByStudent = new Map(students.map((student, index) => [student, index + 2]))
  const failedRows: CsvSkippedRow[] = []
  let createdCount = 0

  const batches = Array.from(
    { length: Math.ceil(nonDuplicateStudents.length / 500) },
    (_, index) => nonDuplicateStudents.slice(index * 500, (index + 1) * 500),
  )
  const batchOutcomes = await mapConcurrent(
    batches,
    (batch) => importSingleBatch(db, campusId, batch, sourceRowByStudent),
    1,
  )
  for (const outcome of batchOutcomes) {
    createdCount += outcome.createdCount
    failedRows.push(...outcome.failedRows)
    firstSupabaseError ??= outcome.firstError
  }

  const rejectedRows = totalParsedRows - createdCount
  const validRows = createdCount
  const allSkipped = [...skippedRows, ...failedRows]

  console.log('[Student Import] Summary:', {
    totalParsedRows,
    validRows,
    rejectedRows,
    selectedCampus: campusId,
    firstSupabaseError,
  })

  if (firstSupabaseError) {
    console.error('[Supabase] First import error details:', {
      code: firstSupabaseError.code,
      message: firstSupabaseError.message,
      details: firstSupabaseError.details,
      hint: firstSupabaseError.hint,
    })
  }

  if (createdCount === 0 && rejectedRows > 0) {
    const detail = firstSupabaseError?.message ? `: ${firstSupabaseError.message}` : ''
    throw new Error(`Import failed${detail}`)
  }

  return {
    totalParsedRows,
    validRows,
    rejectedRows,
    selectedCampus: campusId,
    createdCount,
    firstSupabaseError,
    skippedDetails: allSkipped,
  }
}

export async function updateStudent(payload: {
  studentId: string
  campusId: string
  firstName: string
  lastName: string
  className: string
  section: string
  rollNumber: string
  dateOfBirth?: string | null
  gender?: string | null
  reason: string
}): Promise<Student> {
  const db = requireSupabase()
  await runMutation('update_student', payload.studentId, () => db.rpc('update_student', {
    p_student_id: payload.studentId,
    p_campus_id: payload.campusId,
    p_first_name: payload.firstName,
    p_last_name: payload.lastName,
    p_class_name: payload.className,
    p_section: payload.section,
    p_roll_number: payload.rollNumber || null,
    p_date_of_birth: payload.dateOfBirth || null,
    p_gender: payload.gender || null,
    p_reason: payload.reason,
  }), true)

  const updated = await fetchStudentById(payload.studentId)
  if (!updated) throw new Error('Student was updated, but could not be re-loaded.')
  return updated
}

export async function archiveStudent(studentId: string, reason: string): Promise<void> {
  const db = requireSupabase()
  const data = await runMutation<{ student_id: string; status: string }>('archive_student', studentId, () => db.rpc('archive_student', {
    p_student_id: studentId,
    p_reason: reason,
  }), true)
  if (data?.student_id !== studentId || data.status !== 'ARCHIVED') {
    throw mutationConfirmationError(
      'archive_student',
      studentId,
      'archive_student did not confirm the requested student was archived.',
    )
  }
}

export async function updateGuardian(payload: {
  guardianId: string
  firstName: string
  lastName: string
  phone?: string | null
  email?: string | null
  address?: string | null
  reason: string
}): Promise<void> {
  const db = requireSupabase()
  await runMutation('update_guardian', payload.guardianId, () => db.rpc('update_guardian', {
    p_guardian_id: payload.guardianId,
    p_first_name: payload.firstName,
    p_last_name: payload.lastName,
    p_phone: payload.phone || null,
    p_email: payload.email || null,
    p_address: payload.address || null,
    p_reason: payload.reason,
  }), true)
}

export async function linkStudentGuardian(payload: {
  studentId: string
  guardianId: string
  relationship: string
  isPrimary: boolean
  reason: string
}): Promise<void> {
  const db = requireSupabase()
  await runMutation('link_student_guardian', payload.studentId, () => db.rpc('link_student_guardian', {
    p_student_id: payload.studentId,
    p_guardian_id: payload.guardianId,
    p_relationship: payload.relationship || null,
    p_is_primary: payload.isPrimary,
    p_reason: payload.reason,
  }), true)
}

export async function unlinkStudentGuardian(payload: {
  studentId: string
  guardianId: string
  reason: string
}): Promise<void> {
  const db = requireSupabase()
  await runMutation('unlink_student_guardian', payload.studentId, () => db.rpc('unlink_student_guardian', {
    p_student_id: payload.studentId,
    p_guardian_id: payload.guardianId,
    p_reason: payload.reason,
  }), true)
}
