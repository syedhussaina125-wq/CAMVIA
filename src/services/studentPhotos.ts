import { isSupabaseConfigured, supabase } from '../lib/supabase'

const maximumUploadBytes = 10 * 1024 * 1024
const maximumPhotoLength = 900_000
const profilePhotoSize = 512

function requireSupabase() {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.')
  }
  return supabase
}

function hasErrorCode(error: unknown, expected: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === expected
}

export function studentProfilePhotoErrorMessage(error: unknown, fallback: string): string {
  if (hasErrorCode(error, '42P01') || hasErrorCode(error, 'PGRST205')) {
    return 'Profile pictures need the latest database migration. Ask your administrator to apply it, then retry.'
  }
  if (hasErrorCode(error, '42501')) {
    return 'You do not have permission to change this student profile picture.'
  }
  return fallback
}

export async function fetchStudentProfilePhotos(studentIds: readonly string[]): Promise<Map<string, string>> {
  const photosByStudentId = new Map<string, string>()
  if (studentIds.length === 0) return photosByStudentId

  const db = requireSupabase()
  const chunkSize = 100
  const chunks: string[][] = []
  for (let i = 0; i < studentIds.length; i += chunkSize) {
    chunks.push(studentIds.slice(i, i + chunkSize))
  }

  const results = await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await db
        .from('student_profile_photos')
        .select('student_id, photo')
        .in('student_id', chunk)
      if (error) throw error
      return data ?? []
    }),
  )

  for (const rows of results) {
    for (const row of rows) {
      photosByStudentId.set(row.student_id, row.photo)
    }
  }
  return photosByStudentId
}

export async function fetchStudentProfilePhoto(studentId: string): Promise<string | null> {
  const photos = await fetchStudentProfilePhotos([studentId])
  return photos.get(studentId) ?? null
}

export async function saveStudentProfilePhoto(studentId: string, photo: string | null): Promise<void> {
  const db = requireSupabase()
  if (photo === null) {
    const { data, error } = await db
      .from('student_profile_photos')
      .delete()
      .eq('student_id', studentId)
      .select('student_id')
      .maybeSingle()
    if (error) throw error
    if (!data) throw new Error('The student profile picture was not found or you do not have permission to remove it.')
    return
  }
  if (!photo.startsWith('data:image/jpeg;base64,') || photo.length > maximumPhotoLength) {
    throw new Error('Choose a smaller JPG, PNG, or WebP photo.')
  }

  const { error } = await db
    .from('student_profile_photos')
    .upsert({ student_id: studentId, photo }, { onConflict: 'student_id' })
  if (error) throw error
}

export async function prepareStudentProfilePhoto(file: File): Promise<string> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Choose a JPG, PNG, or WebP image.')
  }
  if (file.size > maximumUploadBytes) {
    throw new Error('Choose a photo under 10 MB.')
  }

  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = profilePhotoSize
    canvas.height = profilePhotoSize
    const context = canvas.getContext('2d')
    if (!context) throw new Error('The photo editor is unavailable in this browser.')

    const scale = Math.max(profilePhotoSize / bitmap.width, profilePhotoSize / bitmap.height)
    const sourceWidth = profilePhotoSize / scale
    const sourceHeight = profilePhotoSize / scale
    context.drawImage(
      bitmap,
      (bitmap.width - sourceWidth) / 2,
      (bitmap.height - sourceHeight) / 2,
      sourceWidth,
      sourceHeight,
      0,
      0,
      profilePhotoSize,
      profilePhotoSize,
    )

    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      const photo = canvas.toDataURL('image/jpeg', quality)
      if (photo.length <= maximumPhotoLength) return photo
    }
    throw new Error('This photo could not be compressed enough. Choose a simpler image.')
  } finally {
    bitmap.close()
  }
}
