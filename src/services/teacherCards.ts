import { supabase } from '../lib/supabase'

export type TeacherCard = {
  userId: string
  name: string
  staffCode: string
  school: string
  campus: string
  photo: string | null
  token: string | null
  status: string
}
export type TeacherAttendanceRow = {
  userId: string
  name: string
  staffCode: string
  campus: string | null
  status: 'PRESENT' | 'ABSENT' | 'LEAVE' | null
  source: 'QR' | 'MANUAL' | null
  recordedAt: string | null
  notes: string | null
}
export type TeacherScanResult = {
  status: 'recorded' | 'already_recorded' | 'invalid' | 'replaced' | 'inactive' | 'outside_school'
  teacherName?: string
  recordedStatus?: string
  date?: string
}
export type MyTeacherAttendance = { date: string; status: string; source: string; recordedAt: string }

const db = supabase as any
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  if (!db) throw new Error('Supabase is not configured.')
  const { data, error } = await db.rpc(name, args)
  if (error) throw new Error(error.message || 'Teacher attendance request failed.')
  return data as T
}
export const getTeacherCard = (userId?: string) => rpc<TeacherCard>('get_teacher_id_card', { target_user: userId ?? null })
export const setTeacherCardPhoto = (userId: string, photo: string | null) => rpc<boolean>('set_teacher_card_photo', { target_user: userId, target_photo: photo })
export const replaceTeacherCard = (userId: string) => rpc<string>('replace_teacher_card', { target_user: userId })
export const scanTeacherCard = (token: string) => rpc<TeacherScanResult>('scan_teacher_attendance', { target_token: token })
export const getTeacherAttendanceRoster = (date?: string) => rpc<TeacherAttendanceRow[]>('teacher_attendance_roster', { target_date: date ?? null })
export const recordTeacherAttendance = (userId: string, date: string, status: 'PRESENT' | 'ABSENT' | 'LEAVE', notes: string) =>
  rpc<boolean>('record_teacher_attendance', { target_user: userId, target_date: date, target_status: status, target_notes: notes })
export const getMyTeacherAttendance = () => rpc<MyTeacherAttendance[]>('my_teacher_attendance')
