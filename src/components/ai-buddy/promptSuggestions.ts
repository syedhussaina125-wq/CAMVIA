import type { Role } from '../../mockData'

export function getAskCamviaSuggestions(role: Role): string[] {
  return [
    ...(role !== 'finance' ? ["Show today's attendance summary."] : []),
    ...(role !== 'teacher' ? ['What is the total outstanding fee balance?'] : []),
  ]
}
