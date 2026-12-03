import { supabase } from '../lib/supabase'

export type HomeworkSubmission = {
  id: string
  responseText: string
  attachmentPath: string | null
  submittedAt: string
  feedback: string
  score: number | null
  reviewedAt: string | null
}
export type HomeworkAssignment = {
  id: string
  campusId: string
  className: string
  section: string
  subject: string
  title: string
  instructions: string
  dueAt: string
  allowLate: boolean
  archivedAt: string | null
  updatedAt: string
  attachmentPath: string | null
  authorId: string
  createdAt: string
  submissionCount: number
  studentCount: number
  mySubmission: HomeworkSubmission | null
  isLate?: boolean
}
export type HomeworkStudentRow = {
  studentId: string
  studentName: string
  studentCode: string
  responseText: string | null
  attachmentPath: string | null
  submittedAt: string | null
  feedback: string | null
  score: number | null
  reviewedAt: string | null
}

const db = supabase as any
function requireDb() {
  if (!db) throw new Error('Supabase is unavailable.')
  return db
}
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await requireDb().rpc(name, args)
  if (error) throw error
  return data as T
}

export async function listHomework(): Promise<HomeworkAssignment[]> {
  const items = await rpc<HomeworkAssignment[]>('my_homework')
  const now = Date.now()
  return (items ?? []).map((item) => ({ ...item, isLate: new Date(item.dueAt).getTime() < now }))
}
export const listHomeworkSubmissions = (assignmentId: string) =>
  rpc<HomeworkStudentRow[]>('homework_submissions_for', { target_assignment: assignmentId })
export const createHomework = (input: {
  campusId: string; className: string; section: string; subject: string
  title: string; instructions: string; dueAt: string; allowLate: boolean
}) => rpc<string>('create_homework_with_options', {
  target_campus: input.campusId, target_class: input.className, target_section: input.section,
  target_subject: input.subject, target_title: input.title, target_instructions: input.instructions,
  target_due: input.dueAt,
  target_allow_late: input.allowLate,
})
export const updateHomework = (assignmentId: string, input: { title: string; instructions: string; dueAt: string; allowLate: boolean; attachmentPath: string | null }) =>
  rpc<boolean>('update_homework', { target_assignment: assignmentId, target_title: input.title, target_instructions: input.instructions, target_due: input.dueAt, target_allow_late: input.allowLate, target_attachment: input.attachmentPath })
export const setHomeworkArchived = (assignmentId: string, archived: boolean) =>
  rpc<boolean>('set_homework_archived', { target_assignment: assignmentId, target_archived: archived })
export const submitHomework = (assignmentId: string, response: string, attachmentPath: string | null) =>
  rpc<string>('submit_homework', { target_assignment: assignmentId, target_response: response, target_attachment: attachmentPath })
export const reviewHomework = (assignmentId: string, studentId: string, feedback: string, score: number | null) =>
  rpc<boolean>('review_homework', { target_assignment: assignmentId, target_student: studentId, target_feedback: feedback, target_score: score })
export const attachHomeworkFile = (assignmentId: string, path: string) =>
  rpc<boolean>('attach_homework_file', { target_assignment: assignmentId, target_path: path })

export async function uploadHomeworkFile(kind: 'assignments' | 'submissions', assignmentId: string, userId: string, file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Files must be 10 MB or smaller.')
  const permitted = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']
  if (!permitted.includes(file.type)) throw new Error('Upload a PDF, image, or Word document.')
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-100)
  const path = `${kind}/${assignmentId}/${userId}/${crypto.randomUUID()}-${safeName}`
  const { error } = await requireDb().storage.from('homework-files').upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw error
  return path
}
export async function homeworkFileUrl(path: string): Promise<string> {
  const { data, error } = await requireDb().storage.from('homework-files').createSignedUrl(path, 300)
  if (error || !data?.signedUrl) throw error ?? new Error('File is unavailable.')
  return data.signedUrl
}
export async function removeUnusedHomeworkFile(path: string): Promise<void> {
  const { error } = await requireDb().storage.from('homework-files').remove([path])
  if (error) throw error
}
