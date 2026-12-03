import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const client = createClient(settings.VITE_SUPABASE_URL, settings.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const { error: loginError } = await client.auth.signInWithPassword({ email: 'admin@camvia.com', password: settings.SUPABASE_TEST_ADMIN_PASSWORD })
if (loginError) throw new Error(`Admin sign-in failed: ${loginError.message}`)

for (const [name, args, check] of [
  ['school_grade_scale', undefined, (data) => Array.isArray(data)],
  ['assessment_audit_history', { target_limit: 5 }, (data) => Array.isArray(data)],
  ['list_assessments', undefined, (data) => Array.isArray(data)],
]) {
  const { data, error } = await client.rpc(name, args)
  if (error || !check(data)) throw new Error(`${name} failed: ${error?.message ?? 'unexpected response'}`)
}

const { data: setup, error: setupError } = await client.rpc('school_setup_snapshot')
if (setupError || !setup?.sections?.length) throw new Error(`School setup failed: ${setupError?.message ?? 'missing sections'}`)
const { data: source } = await client.rpc('school_progression_preview')
const mapping = source.map((item) => ({ campusId: item.campusId, fromClass: item.className, fromSection: item.section, toClass: item.className, toSection: item.section }))
const { data: preview, error: previewError } = await client.rpc('preview_school_year_advance', { target_label: 'READ ONLY 085 CHECK', target_mapping: mapping })
if (previewError || !Array.isArray(preview?.blockers)) throw new Error(`Year-end preview failed: ${previewError?.message ?? 'invalid response'}`)

const fakeId = '00000000-0000-4000-8000-000000000000'
for (const [name, args] of [
  ['remove_draft_assessment', { target_id: fakeId }],
  ['save_assessment_marks_bulk', { target_id: fakeId, target_marks: [{ studentId: fakeId, score: 50, absent: false }] }],
  ['advance_school_year_with_timetable', { target_label: '', target_mapping: mapping, target_copy_lessons: true }],
]) {
  const { error } = await client.rpc(name, args)
  if (!error || error.code === 'PGRST202') throw new Error(`${name} did not enforce its invalid-input guard.`)
}
await client.auth.signOut()
console.log('Migration 085 authenticated read and invalid-input checks passed; no school data changed.')
