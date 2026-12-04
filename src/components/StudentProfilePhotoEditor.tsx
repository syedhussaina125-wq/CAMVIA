import { useEffect, useState, type ChangeEvent } from 'react'
import { StudentAvatar } from './StudentAvatar'
import {
  fetchStudentProfilePhoto,
  prepareStudentProfilePhoto,
  saveStudentProfilePhoto,
  studentProfilePhotoErrorMessage,
} from '../services/studentPhotos'

type StudentProfilePhotoEditorProps = Readonly<{
  studentId: string
  firstName: string
  lastName: string
  photo?: string | null
  onSaved: (photo: string | null) => void
}>

export function StudentProfilePhotoEditor({
  studentId,
  firstName,
  lastName,
  photo: initialPhoto,
  onSaved,
}: StudentProfilePhotoEditorProps) {
  const [photo, setPhoto] = useState<string | null>(initialPhoto ?? null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void fetchStudentProfilePhoto(studentId)
      .then((currentPhoto) => {
        if (active) setPhoto(currentPhoto)
      })
      .catch((failure: unknown) => {
        if (!active) return
        console.error('[Supabase] Student profile photo request failed:', failure)
        setError(studentProfilePhotoErrorMessage(failure, 'The profile picture could not be loaded.'))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [studentId])

  async function savePhoto(nextPhoto: string | null) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await saveStudentProfilePhoto(studentId, nextPhoto)
      setPhoto(nextPhoto)
      onSaved(nextPhoto)
    } catch (failure) {
      console.error('[Supabase] Student profile photo save failed:', failure)
      setError(studentProfilePhotoErrorMessage(failure, 'The profile picture could not be saved. Check your connection and permissions, then retry.'))
    } finally {
      setSaving(false)
    }
  }

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || saving) return

    setSaving(true)
    setError('')
    try {
      const nextPhoto = await prepareStudentProfilePhoto(file)
      await saveStudentProfilePhoto(studentId, nextPhoto)
      setPhoto(nextPhoto)
      onSaved(nextPhoto)
    } catch (failure) {
      console.error('[Student] Profile photo update failed:', failure)
      setError(failure instanceof Error
        ? failure.message
        : studentProfilePhotoErrorMessage(failure, 'The profile picture could not be saved. Check your connection and permissions, then retry.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="student-profile-photo-editor" aria-labelledby="student-profile-photo-title">
      <h3 id="student-profile-photo-title">Student profile picture</h3>
      <div className="student-profile-photo-content">
        <StudentAvatar firstName={firstName} lastName={lastName} photo={photo} />
        <div>
          <label>
            Choose picture
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              aria-describedby="student-profile-photo-help"
              disabled={loading || saving}
              onChange={(event) => void handlePhotoChange(event)}
            />
          </label>
          <p id="student-profile-photo-help">JPG, PNG, or WebP · Up to 10 MB · Automatically cropped and optimized</p>
        </div>
      </div>
      {photo && (
        <button type="button" className="secondary-button" disabled={loading || saving} onClick={() => void savePhoto(null)}>
          Remove picture
        </button>
      )}
      {loading && <p role="status">Loading picture…</p>}
      {saving && <p role="status">Saving picture…</p>}
      {error && <p className="fee-form-error" role="alert">{error}</p>}
    </section>
  )
}
