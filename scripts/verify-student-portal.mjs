import { createClient } from '@supabase/supabase-js'
import { readFile, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const folder = join(homedir(), 'Downloads')
const filename = (await readdir(folder)).filter((name) => /^camvia-student-credentials-.*\.csv$/.test(name)).sort().at(-1)
if (!filename) throw new Error('No generated student credentials file was found.')
const rows = (await readFile(join(folder, filename), 'utf8')).split(/\r?\n/).slice(1).filter(Boolean)
const sample = [rows[0], rows[Math.floor(rows.length / 2)], rows.at(-1)]
for (const line of sample) {
  const fields = line?.match(/"(?:[^"]|"")*"/g)?.map((value) => value.slice(1, -1).replaceAll('""', '"'))
  if (!fields || fields.length !== 5 || !/^[0-9]{6}$/.test(fields[4])) throw new Error('The credential file has an invalid sample row.')
  const code = fields[0]
  const pin = fields[4]
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.trim().toLowerCase()))
  const hash = Array.from(new Uint8Array(digest).subarray(0, 24), (byte) => byte.toString(16).padStart(2, '0')).join('')
  const email = `id-${hash}@students.camvia.invalid`
  const client = createClient(settings.VITE_SUPABASE_URL, settings.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  const { data: signedIn, error: signInError } = await client.auth.signInWithPassword({ email, password: `Camvia6!${pin}` })
  if (signInError || signedIn.user?.app_metadata?.camvia_account_type !== 'student') throw new Error('A generated student login failed.')
  for (const name of ['get_my_student_account', 'get_parent_dashboard', 'my_homework', 'school_year_summary', 'my_timetable', 'list_assessments']) {
    const { data, error } = await client.rpc(name, name === 'my_timetable' ? { target_year: null } : undefined)
    if (error || data === null) throw new Error(`${name} failed for a generated student account: ${error?.message ?? 'empty result'}`)
    if (name === 'get_my_student_account' && data.studentId !== code) throw new Error('Student account ID did not match the generated login.')
  }
  await client.auth.signOut()
}
process.stdout.write('Three generated student sign-ins and portal RPC checks passed.\n')
