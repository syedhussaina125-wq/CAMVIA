import { isSupabaseConfigured, supabase } from '../lib/supabase'

export type TeachingSection = { campusId: string; className: string; section: string }
export type TeachingOptions = { sections: TeachingSection[]; subjects: string[] }

export async function fetchTeachingOptions(_schoolId: string): Promise<TeachingOptions> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await (supabase as any).rpc('school_setup_snapshot')
  if (error) throw error
  return {
    sections: (data.sections as Array<TeachingSection & { active: boolean }>).filter((row) => row.active)
      .map(({ campusId, className, section }) => ({ campusId, className, section }))
      .sort((a, b) => a.className.localeCompare(b.className, undefined, { numeric: true }) || a.section.localeCompare(b.section, undefined, { numeric: true })),
    subjects: (data.subjects as Array<{ name: string; active: boolean }>).filter((row) => row.active).map((row) => row.name).sort((a, b) => a.localeCompare(b)),
  }
}
