import { createClient } from '@supabase/supabase-js'
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); const value = line.slice(index + 1).trim(); return [line.slice(0, index), value.replace(/^(["'])(.*)\1$/, '$2')] }))
const url = settings.VITE_SUPABASE_URL
const anonKey = settings.VITE_SUPABASE_ANON_KEY
const password = settings.SUPABASE_TEST_ADMIN_PASSWORD
const email = process.env.CAMVIA_BACKFILL_ADMIN_EMAIL ?? 'admin@test.edupulse.local'
if (!url || !anonKey || !password) throw new Error('Supabase URL, anon key, or admin password is unavailable.')
const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { error: signInError } = await client.auth.signInWithPassword({ email, password })
if (signInError) throw new Error(`Admin sign-in failed: ${signInError.message}`)
const { data: initial, error: listError } = await client.rpc('list_missing_student_accounts', { target_after: null, target_limit: 1 })
if (listError) throw new Error(`Account listing failed: ${listError.message}`)
if (process.argv.includes('--check')) {
  process.stdout.write(`Admin access verified. Missing account sample available: ${initial.length > 0}.\n`)
  process.exit(0)
}

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const output = process.env.CAMVIA_BACKFILL_OUTPUT ?? join(homedir(), 'Downloads', `camvia-student-credentials-${stamp}.csv`)
const failedOutput = output.replace(/\.csv$/i, '-failures.csv')
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
await writeFile(output, 'Student ID,Name,Class,Section,6-digit PIN\r\n', { flag: 'wx', mode: 0o600 })
await writeFile(failedOutput, 'Student ID,Reason\r\n', { flag: 'wx', mode: 0o600 })
let cursor = null
let issued = 0
let failed = 0
let processed = 0
const maxAccounts = Number(process.env.CAMVIA_BACKFILL_MAX ?? 0)
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
while (true) {
  const { data: batch, error } = await client.rpc('list_missing_student_accounts', { target_after: cursor, target_limit: 50 })
  if (error) throw new Error(`Backfill stopped after ${processed}: ${error.message}. Credentials saved to ${output}`)
  if (!batch?.length) break
  for (const row of batch) {
    let data
    let creationError
    let detail
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await client.functions.invoke('create-student-account', { body: { studentId: row.studentId, action: 'ensure' } })
      data = response.data
      creationError = response.error
      detail = creationError?.context?.clone ? await creationError.context.clone().json().catch(() => null) : null
      if (!creationError || ![429, 500, 502, 503, 504].includes(creationError.context?.status)) break
      await pause(Math.min(60_000, 5_000 * 2 ** attempt))
    }
    if (creationError || !data?.password) {
      const reason = detail?.error ?? data?.error ?? creationError?.message ?? 'PIN was not returned; check the student account before resetting.'
      await appendFile(failedOutput, [row.studentCode, reason].map(csv).join(',') + '\r\n')
      failed++
    } else {
      await appendFile(output, [row.studentCode, row.name, row.className, row.section, data.password].map(csv).join(',') + '\r\n')
      issued++
    }
    processed++
    if (processed % 50 === 0) process.stdout.write(`Processed ${processed}; issued ${issued}; failed ${failed}.\n`)
    if (maxAccounts > 0 && processed >= maxAccounts) break
    await pause(250)
  }
  if (maxAccounts > 0 && processed >= maxAccounts) break
  cursor = batch[batch.length - 1].studentId
  if (batch.length < 50) break
}
await client.auth.signOut()
process.stdout.write(`Complete: issued ${issued}, failed ${failed}. Credentials: ${output}. Failures: ${failedOutput}.\n`)
