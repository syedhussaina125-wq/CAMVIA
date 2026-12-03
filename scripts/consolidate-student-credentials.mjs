import { readFile, readdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const folder = join(homedir(), 'Downloads')
const names = (await readdir(folder)).filter((name) => /^camvia-student-credentials-.*\.csv$/.test(name)
  && !name.endsWith('-failures.csv') && !name.includes('-all-new-')).sort()
const parse = (line) => line.match(/"(?:[^"]|"")*"/g)?.map((value) => value.slice(1, -1).replaceAll('""', '"')) ?? []
const rows = []
for (const name of names) {
  for (const line of (await readFile(join(folder, name), 'utf8')).split(/\r?\n/).slice(1)) {
    const row = parse(line)
    if (row.length === 5) rows.push(row)
    else if (line.trim()) throw new Error(`Malformed credential row in ${name}.`)
  }
}
if (rows.length !== 998 || new Set(rows.map((row) => row[0])).size !== rows.length
  || rows.some((row) => !/^[0-9]{6}$/.test(row[4]))) {
  throw new Error(`Credential reconciliation failed: ${rows.length} rows, ${new Set(rows.map((row) => row[0])).size} unique student IDs.`)
}
rows.sort((a, b) => a[0].localeCompare(b[0], undefined, { numeric: true }))
const cell = (value) => `"${(/^[=+\-@]/u.test(value.trimStart()) ? `'${value}` : value).replaceAll('"', '""')}"`
const output = join(folder, 'camvia-student-credentials-all-new-2026-11-30.csv')
await writeFile(output, 'Student ID,Name,Class,Section,6-digit PIN\r\n' +
  rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n', { flag: 'wx', mode: 0o600 })
process.stdout.write(`Consolidated ${rows.length} unique new credentials into ${output}.\n`)
