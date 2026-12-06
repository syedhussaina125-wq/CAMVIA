import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { StudentAvatar } from './StudentAvatar'
import {
  fetchStudentProfilePhoto,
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
  const [draftUrl, setDraftUrl] = useState<string | null>(null)
  const [zoom, setZoom] = useState(1)
  const [offsetX, setOffsetX] = useState(0)
  const [offsetY, setOffsetY] = useState(0)
  const draftImgRef = useRef<HTMLImageElement | null>(null)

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

  useEffect(() => () => {
    if (draftUrl) URL.revokeObjectURL(draftUrl)
  }, [draftUrl])

  function cancelAdjustment() {
    if (draftUrl) URL.revokeObjectURL(draftUrl)
    setDraftUrl(null)
    setZoom(1)
    setOffsetX(0)
    setOffsetY(0)
  }

  async function applyAdjustment() {
    const img = draftImgRef.current
    if (!img || saving) return

    setSaving(true)
    setError('')
    try {
      const size = 256
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Image editor is unavailable in this browser.')

      const baseScale = Math.max(size / img.naturalWidth, size / img.naturalHeight)
      const drawWidth = img.naturalWidth * baseScale * zoom
      const drawHeight = img.naturalHeight * baseScale * zoom
      const dx = (size - drawWidth) / 2 + (offsetX / 100) * size
      const dy = (size - drawHeight) / 2 + (offsetY / 100) * size

      ctx.clearRect(0, 0, size, size)
      ctx.drawImage(img, dx, dy, drawWidth, drawHeight)

      const nextPhoto = canvas.toDataURL('image/jpeg', 0.85)
      await saveStudentProfilePhoto(studentId, nextPhoto)
      setPhoto(nextPhoto)
      onSaved(nextPhoto)
      cancelAdjustment()
    } catch (failure) {
      console.error('[Student] Profile photo update failed:', failure)
      setError(failure instanceof Error
        ? failure.message
        : studentProfilePhotoErrorMessage(failure, 'The profile picture could not be saved. Check your connection and permissions, then retry.'))
    } finally {
      setSaving(false)
    }
  }

  function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || saving) return

    if (file.size > 10 * 1024 * 1024) {
      setError('Please choose an image smaller than 10 MB.')
      return
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please choose a JPG, PNG, or WebP image.')
      return
    }

    setError('')
    if (draftUrl) URL.revokeObjectURL(draftUrl)
    setDraftUrl(URL.createObjectURL(file))
    setZoom(1)
    setOffsetX(0)
    setOffsetY(0)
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
              onChange={handlePhotoChange}
            />
          </label>
          <p id="student-profile-photo-help">JPG, PNG, or WebP · Up to 10 MB · Adjust zoom and position before saving</p>
        </div>
      </div>
      {draftUrl && (
        <div style={{ marginTop: '12px', padding: '12px', border: '1px solid #e2e8f0', borderRadius: '12px', background: '#f8fafc', display: 'grid', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            <div
              style={{
                width: '120px',
                height: '120px',
                borderRadius: '50%',
                overflow: 'hidden',
                border: '2px solid #cbd5e1',
                background: '#e2e8f0',
                position: 'relative',
                flexShrink: 0,
              }}
            >
              <img
                ref={draftImgRef}
                src={draftUrl}
                alt="Profile picture preview"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  transform: `translate(${offsetX}%, ${offsetY}%) scale(${zoom})`,
                  transformOrigin: 'center center',
                  userSelect: 'none',
                  pointerEvents: 'none',
                }}
              />
            </div>
            <div style={{ flex: '1 1 200px', display: 'grid', gap: '8px' }}>
              <label style={{ display: 'grid', gap: '4px', fontSize: '0.82rem', fontWeight: 600 }}>
                Zoom ({zoom.toFixed(2)}x)
                <input type="range" min={1} max={2.5} step={0.05} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} />
              </label>
              <label style={{ display: 'grid', gap: '4px', fontSize: '0.82rem', fontWeight: 600 }}>
                Horizontal position ({offsetX}%)
                <input type="range" min={-50} max={50} step={1} value={offsetX} onChange={(e) => setOffsetX(Number(e.target.value))} />
              </label>
              <label style={{ display: 'grid', gap: '4px', fontSize: '0.82rem', fontWeight: 600 }}>
                Vertical position ({offsetY}%)
                <input type="range" min={-50} max={50} step={1} value={offsetY} onChange={(e) => setOffsetY(Number(e.target.value))} />
              </label>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            <button type="button" className="secondary-button compact-button" disabled={saving} onClick={() => { setZoom(1); setOffsetX(0); setOffsetY(0) }}>
              Reset
            </button>
            <button type="button" className="secondary-button compact-button" disabled={saving} onClick={cancelAdjustment}>
              Cancel
            </button>
            <button type="button" className="primary-button compact-button" disabled={saving} onClick={() => void applyAdjustment()}>
              {saving ? 'Saving…' : 'Apply & Save'}
            </button>
          </div>
        </div>
      )}
      {photo && !draftUrl && (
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
