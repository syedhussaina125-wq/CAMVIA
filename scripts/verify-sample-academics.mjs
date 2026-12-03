import { createClient } from '@supabase/supabase-js'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const credentials = JSON.parse(await readFile(join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'CAMVIA', 'sample-teacher-credentials.json'), 'utf8'))
for (const account of [credentials.accounts.find((item) => item.className === '1' && item.section === 'B'),
  credentials.accounts.find((item) => item.subject === 'Mathematics')]) {
  if (!account) throw new Error('Expected sample credential is missing.')
  const client = createClient(settings.VITE_SUPABASE_URL, settings.VITE_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } })
  const { error: loginError } = await client.auth.signInWithPassword({ email: account.email, password: account.password })
  if (loginError) throw new Error(`${account.name} could not sign in: ${loginError.message}`)
  const results = await Promise.all([
    client.rpc('my_timetable', { target_year: null }),
    client.rpc('my_homework'),
    client.rpc('list_assessments'),
    client.rpc('school_grade_scale'),
  ])
  for (const [index, result] of results.entries()) if (result.error || !Array.isArray(result.data))
    throw new Error(`${account.name} academic RPC ${index} failed: ${result.error?.message ?? 'unexpected data'}`)
  if (!results[0].data.length || !results[2].data.length) throw new Error(`${account.name} has no visible timetable or assessments.`)
  if (account.className && !results[1].data.length) throw new Error(`${account.name} has no visible homework.`)
  console.log(`${account.name}: ${results[0].data.length} timetable lessons, ${results[1].data.length} homework assignments, ${results[2].data.length} assessments.`)
  await client.auth.signOut()
}
console.log('Sample teacher sign-in and academic read checks passed.')
