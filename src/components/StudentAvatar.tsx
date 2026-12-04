import { useState } from 'react'
import { UserRound } from 'lucide-react'

type StudentAvatarProps = Readonly<{
  firstName: string
  lastName: string
  photo?: string | null
}>

export function StudentAvatar({ firstName, lastName, photo }: StudentAvatarProps) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null)
  const name = `${firstName} ${lastName}`.trim()
  const initials = [firstName, lastName]
    .map((part) => Array.from(part.trim())[0] ?? '')
    .join('')
    .toUpperCase()
  const availablePhoto = photo && photo !== failedPhoto ? photo : null
  const accessibleName = name || 'student'

  return (
    <span className="student-profile-avatar">
      {availablePhoto ? (
        <img
          src={availablePhoto}
          alt={`Profile photo of ${accessibleName}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailedPhoto(availablePhoto)}
        />
      ) : initials ? (
        <span role="img" aria-label={`Profile photo of ${accessibleName}`}>{initials}</span>
      ) : (
        <span role="img" aria-label={`Profile photo of ${accessibleName}`}>
          <UserRound size={18} aria-hidden="true" />
        </span>
      )}
    </span>
  )
}
