import { createClient } from '@supabase/supabase-js'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const folder = join(homedir(), 'Downloads')
const files = (await readdir(folder)).filter((name) => /^camvia-student-credentials-.*\.csv$/.test(name) && !name.endsWith('-failures.csv')).sort()
const parse = (line) => line.match(/"(?:[^"]|"")*"/g)?.map((value) => value.slice(1, -1).replaceAll('""', '"')) ?? []
const issued = new Set()
for (const file of files) {
  for (const line of (await readFile(join(folder, file), 'utf8')).split(/\r?\n/).slice(1)) {
    const row = parse(line); if (row.length === 5) issued.add(row[0])
  }
}
const firstFailures = files[0].replace(/\.csv$/, '-failures.csv')
const unknown = (await readFile(join(folder, firstFailures), 'utf8')).split(/\r?\n/).slice(1)
  .map(parse).filter((row) => row.length === 2 && !issued.has(row[0]))
if (unknown.length !== 1) throw new Error(`Expected exactly one undelivered PIN; found ${unknown.length}.`)
const client = createClient(settings.VITE_SUPABASE_URL, settings.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
const { error: loginError } = await client.auth.signInWithPassword({ email: 'admin@camvia.com', password: settings.SUPABASE_TEST_ADMIN_PASSWORD })
if (loginError) throw loginError
const { data: candidates, error: lookupError } = await client.from('students')
  .select('id,student_code,first_name,last_name,class_name,section').eq('student_code',unknown[0][0])
if (lookupError || candidates?.length !== 1) throw new Error(`Could not uniquely identify the undelivered student account: ${lookupError?.message ?? 'ambiguous record'}`)
const student = candidates[0]
const { data, error } = await client.functions.invoke('create-student-account', { body: { studentId: student.id, action: 'reset-password' } })
if (error || !/^[0-9]{6}$/.test(data?.password ?? '')) throw new Error(`Could not recover the undelivered PIN: ${error?.message ?? 'missing PIN'}`)
const output = join(folder, `camvia-student-credentials-recovered-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.csv`)
const csv = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`
await writeFile(output, 'Student ID,Name,Class,Section,6-digit PIN\r\n' +
  [student.student_code,`${student.first_name} ${student.last_name}`,student.class_name,student.section,data.password].map(csv).join(',') + '\r\n',
  { flag: 'wx', mode: 0o600 })
await client.auth.signOut()
process.stdout.write(`Recovered one undelivered PIN. Credentials: ${output}.\n`)
