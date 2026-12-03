const studentEmailDomain = 'students.camvia.invalid'

export async function studentSignInEmail(studentCode: string): Promise<string> {
  const normalized = studentCode.trim().toLowerCase()
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(normalized))
  const hash = Array.from(new Uint8Array(digest).subarray(0, 24), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
  return `id-${hash}@${studentEmailDomain}`
}

export function legacyStudentSignInEmail(studentCode: string): string | null {
  return /^stu-[0-9a-f]{16}$/.test(studentCode) ? `${studentCode}@${studentEmailDomain}` : null
}

export function studentAuthPassword(password: string): string {
  // Keep six-digit student PINs compatible with the shared Auth password format.
  return /^[0-9]{6}$/.test(password) ? `Camvia6!${password}` : password
}
