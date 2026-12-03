import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const accounts = [['admin@camvia.com', settings.SUPABASE_TEST_ADMIN_PASSWORD, 'admin']]
if (process.env.CAMVIA_VERIFY_TEACHER_EMAIL && process.env.CAMVIA_VERIFY_TEACHER_PASSWORD) {
  accounts.push([process.env.CAMVIA_VERIFY_TEACHER_EMAIL, process.env.CAMVIA_VERIFY_TEACHER_PASSWORD, 'teacher'])
}
for (const [email, password, role] of accounts) {
  const client = createClient(settings.VITE_SUPABASE_URL, settings.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: loginError } = await client.auth.signInWithPassword({ email, password })
  if (loginError) throw new Error(`${role} sign-in failed: ${loginError.message}`)
  for (const name of ['school_year_summary', 'my_timetable']) {
    const { data, error } = await client.rpc(name, name === 'my_timetable' ? { target_year: null } : undefined)
    if (error || !Array.isArray(data)) throw new Error(`${role} ${name} failed: ${error?.message ?? 'unexpected response'}`)
  }
  const { data: preview, error: previewError } = await client.rpc('school_progression_preview')
  if (role === 'admin' && (previewError || !Array.isArray(preview))) throw new Error(`Admin progression preview failed: ${previewError?.message ?? 'unexpected response'}`)
  if (role === 'teacher' && (!previewError || preview !== null)) throw new Error('Teacher unexpectedly accessed progression preview.')
  if (role === 'admin') {
    const { data: setup, error: setupError } = await client.rpc('school_setup_snapshot')
    if (setupError || !Array.isArray(setup?.periods) || !Array.isArray(setup?.sections)) throw new Error(`School setup failed: ${setupError?.message ?? 'unexpected response'}`)
    const mapping = preview.map((row) => ({ campusId: row.campusId, fromClass: row.className, fromSection: row.section, toClass: row.className, toSection: row.section }))
    const { data: yearPreview, error: yearError } = await client.rpc('preview_school_year_advance', { target_label: 'VERIFICATION ONLY', target_mapping: mapping })
    if (yearError || !Array.isArray(yearPreview?.blockers) || !Array.isArray(yearPreview?.warnings)) throw new Error(`Year-end preview failed: ${yearError?.message ?? 'unexpected response'}`)
    process.stdout.write(`Setup: ${setup.campuses.length} campuses, ${setup.sections.length} sections, ${setup.periods.length} periods. Year-end preview: ${yearPreview.students} students, ${yearPreview.blockers.length} blockers.\n`)
    for (const name of ['school_subject_names', 'school_section_roster_counts', 'list_assessments', 'assessment_report_summary']) {
      const { data, error } = await client.rpc(name)
      if (error || !Array.isArray(data)) throw new Error(`${name} failed: ${error?.message ?? 'unexpected response'}`)
    }
  }
  await client.auth.signOut()
}
process.stdout.write(`Authenticated timetable API checks passed for ${accounts.map((account) => account[2]).join(' and ')}.\n`)
