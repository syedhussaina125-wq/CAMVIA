import { createClient } from '@supabase/supabase-js'
import { execSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const schoolId = 'a1100000-0000-4000-8000-000000000011'
const organizationId = 'a1100000-0000-4000-8000-000000000001'
const campusId = 'a1100000-0000-4000-8000-000000000021'
const marker = 'CAMVIA_SAMPLE_ACADEMICS_2026'
const classTeachers = [
  ['1', 'B', 'Ayesha Malik'], ['2', 'A', 'Hina Raza'], ['2', 'B', 'Samina Qureshi'],
  ['3', 'A', 'Fatima Noor'], ['3', 'B', 'Rabia Ashraf'], ['4', 'A', 'Sana Javed'],
  ['4', 'B', 'Mariam Khan'], ['5', 'A', 'Nida Farooq'], ['5', 'B', 'Saba Iqbal'],
  ['6', 'A', 'Bilal Ahmed'], ['6', 'B', 'Zainab Tariq'], ['7', 'A', 'Hamza Shahid'],
  ['7', 'B', 'Mehwish Ali'], ['8', 'A', 'Usman Khalid'], ['8', 'B', 'Sidra Jamil'],
  ['9', 'A', 'Kamran Saleem'], ['9', 'B', 'Anam Zahra'], ['10', 'B', 'Farhan Akram'],
]
const subjectTeachers = [
  ['English', 'Sarah Nadeem'], ['Mathematics', 'Imran Siddiqui'], ['Science', 'Nadia Saeed'],
  ['Urdu', 'Farah Yousaf'], ['Islamiyat', 'Hafsa Mahmood'], ['Pakistan Studies', 'Salman Rauf'],
  ['Computer Science', 'Adnan Mirza'],
]
const roster = [
  ...classTeachers.map(([className, section, name]) => ({ name, className, section })),
  ...subjectTeachers.map(([subject, name]) => ({ name, subject })),
].map((item) => ({ ...item, email: `${item.name.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.$/, '')}@sample.camvia.example` }))

const dotenv = await readFile('.env.local', 'utf8')
const settings = Object.fromEntries(dotenv.split(/\r?\n/).filter((line) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(line))
  .map((line) => { const index = line.indexOf('='); return [line.slice(0, index), line.slice(index + 1).trim().replace(/^(["'])(.*)\1$/, '$2')] }))
const output = execSync('npx --no-install supabase projects api-keys --reveal --output json', { encoding: 'utf8', maxBuffer: 2_000_000 })
const keys = JSON.parse(output.slice(output.indexOf('[')))
const serviceKey = keys.find((item) => item.name === 'service_role')?.api_key
if (!serviceKey || !settings.VITE_SUPABASE_URL) throw new Error('Linked project API credentials are unavailable.')
const service = createClient(settings.VITE_SUPABASE_URL, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const { data: school, error: schoolError } = await service.from('schools').select('id,name,organization_id').eq('id', schoolId).single()
if (schoolError || school?.organization_id !== organizationId || !school.name.includes('Test')) throw new Error('Refusing to seed outside the expected test school.')
const credentialDir = join(process.env.LOCALAPPDATA ?? process.env.TEMP ?? '.', 'CAMVIA')
const credentialPath = join(credentialDir, 'sample-teacher-credentials.json')
await mkdir(credentialDir, { recursive: true })
let credentials = { school: school.name, marker, accounts: [] }
try { credentials = JSON.parse(await readFile(credentialPath, 'utf8')) } catch (error) { if (error.code !== 'ENOENT') throw error }
if (credentials.marker !== marker || credentials.school !== school.name) throw new Error('Existing credential file belongs to a different sample seed.')

let created = 0
let reused = 0
for (const teacher of roster) {
  const { data: existing, error: lookupError } = await service.from('profiles').select('id,email,full_name,school_id').eq('email', teacher.email).maybeSingle()
  if (lookupError) throw lookupError
  if (existing && (existing.school_id !== schoolId || existing.full_name !== teacher.name)) throw new Error(`Existing account conflicts with ${teacher.email}.`)
  if (existing) { reused += 1; continue }
  const password = randomBytes(18).toString('base64url')
  const { data, error } = await service.auth.admin.createUser({ email: teacher.email, password, email_confirm: true,
    user_metadata: { full_name: teacher.name, sample_seed: marker } })
  if (error || !data?.user) throw new Error(`Could not create ${teacher.name}: ${error?.message ?? 'no user returned'}`)
  credentials.accounts.push({ name: teacher.name, email: teacher.email, password, className: teacher.className ?? null,
    section: teacher.section ?? null, subject: teacher.subject ?? null })
  await writeFile(credentialPath, JSON.stringify(credentials, null, 2), { mode: 0o600 })
  const { error: scopeError } = await service.from('profiles').update({ organization_id: organizationId,
    school_id: schoolId, campus_id: campusId, full_name: teacher.name, role: 'TEACHER', status: 'INACTIVE' }).eq('id', data.user.id)
  if (scopeError) throw new Error(`Created ${teacher.name} but could not set school scope: ${scopeError.message}`)
  created += 1
}
console.log(`Sample teacher accounts ready: ${created} created, ${reused} reused. Credentials stored at ${credentialPath}.`)
