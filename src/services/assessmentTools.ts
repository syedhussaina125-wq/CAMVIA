export type GradeBand = { minimum: number; grade: string }
export type ReportResult = { id: string; yearId: string; yearLabel?: string; term: string; subject: string; title: string; date: string; studentScore: number | null; studentAbsent: boolean | null; maximumScore: number }
export type ReportGroup = { yearId: string; yearLabel?: string; term: string; subject: string; earned: number; maximum: number; percentage: number; grade: string; count: number }

export const defaultGradeBands: GradeBand[] = [
  { minimum: 90, grade: 'A+' }, { minimum: 80, grade: 'A' }, { minimum: 70, grade: 'B' },
  { minimum: 60, grade: 'C' }, { minimum: 50, grade: 'D' }, { minimum: 0, grade: 'F' },
]

export function gradeFor(percentage: number, bands: GradeBand[]): string {
  return [...bands].sort((a, b) => b.minimum - a.minimum).find((band) => percentage >= band.minimum)?.grade ?? '—'
}

export function summarizeResults(results: ReportResult[], bands: GradeBand[]): ReportGroup[] {
  const groups = new Map<string, ReportGroup>()
  for (const result of results) {
    const key = `${result.yearId}|${result.term}|${result.subject}`
    const group = groups.get(key) ?? { yearId: result.yearId, yearLabel: result.yearLabel, term: result.term, subject: result.subject, earned: 0, maximum: 0, percentage: 0, grade: '', count: 0 }
    group.earned += result.studentAbsent ? 0 : Number(result.studentScore ?? 0)
    group.maximum += Number(result.maximumScore)
    group.count += 1
    groups.set(key, group)
  }
  return [...groups.values()].map((group) => ({ ...group, percentage: group.maximum ? Math.round(1000 * group.earned / group.maximum) / 10 : 0, grade: gradeFor(group.maximum ? 100 * group.earned / group.maximum : 0, bands) }))
}

export function summarizeTerms(groups: ReportGroup[], bands: GradeBand[]) {
  const terms = new Map<string, { yearId: string; yearLabel?: string; term: string; earned: number; maximum: number }>()
  for (const group of groups) {
    const key = `${group.yearId}|${group.term}`
    const current = terms.get(key) ?? { yearId: group.yearId, yearLabel: group.yearLabel, term: group.term, earned: 0, maximum: 0 }
    current.earned += group.earned; current.maximum += group.maximum
    terms.set(key, current)
  }
  return [...terms.values()].map((item) => {
    const percentage = item.maximum ? Math.round(1000 * item.earned / item.maximum) / 10 : 0
    return { ...item, percentage, grade: gradeFor(percentage, bands) }
  })
}

export function parseMarksCsv(content: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < content.length; index += 1) {
    const char = content[index]
    if (char === '"') {
      if (quoted && content[index + 1] === '"') { cell += '"'; index += 1 }
      else quoted = !quoted
    } else if (char === ',' && !quoted) { row.push(cell.trim()); cell = '' }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && content[index + 1] === '\n') index += 1
      row.push(cell.trim()); if (row.some(Boolean)) rows.push(row)
      row = []; cell = ''
    } else cell += char
  }
  if (quoted) throw new Error('The CSV contains an unfinished quoted field.')
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row)
  return rows
}

export async function downloadReportCardPdf(identity: { name: string; studentId: string; school: string; className: string; section: string }, results: ReportResult[], groups: ReportGroup[], bands: GradeBand[]) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  pdf.setFontSize(17); pdf.text(identity.school || 'School', 14, 18)
  pdf.setFontSize(12); pdf.text('Academic Report Card', 14, 27)
  pdf.setFontSize(10)
  pdf.text(`Student: ${identity.name}`, 14, 36)
  pdf.text(`Student ID: ${identity.studentId}    Class: ${identity.className}-${identity.section}`, 14, 42)
  const terms = [...new Set(results.map((item) => `${item.yearId}|${item.term}`))]
  let top = 52
  for (const termKey of terms) {
    const [yearId, term] = termKey.split('|')
    const termGroups = groups.filter((item) => item.yearId === yearId && item.term === term)
    if (top > 230) { pdf.addPage(); top = 20 }
    pdf.setFontSize(11); pdf.text(`${termGroups[0]?.yearLabel ?? 'Academic year'} · ${term}`, 14, top)
    autoTable(pdf, { startY: top + 3, head: [['Subject', 'Assessments', 'Marks', 'Percent', 'Grade']],
      body: termGroups.map((item) => [item.subject, String(item.count), `${item.earned} / ${item.maximum}`, `${item.percentage}%`, item.grade]),
      theme: 'grid', margin: { left: 14, right: 14 }, styles: { fontSize: 9 } })
    const lastY = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? top + 20
    const earned = termGroups.reduce((sum, item) => sum + item.earned, 0)
    const maximum = termGroups.reduce((sum, item) => sum + item.maximum, 0)
    const percent = maximum ? Math.round(1000 * earned / maximum) / 10 : 0
    pdf.setFontSize(10); pdf.text(`Term total: ${earned} / ${maximum}  (${percent}%)  Grade: ${gradeFor(percent, bands)}`, 14, lastY + 7)
    top = lastY + 17
  }
  if (top > 255) { pdf.addPage(); top = 20 }
  pdf.setFontSize(9); pdf.text(`Generated ${new Date().toLocaleDateString()} from published school results.`, 14, top + 4)
  pdf.text('__________________________                  __________________________', 14, Math.min(top + 22, 278))
  pdf.text('Class teacher                                                Principal', 14, Math.min(top + 28, 284))
  pdf.save(`report-card-${identity.studentId}.pdf`)
}

export type AcademicHistory = {
  studentId: string; name: string; school: string
  placements: Array<{ yearId: string; year: string; className: string; section: string; campus: string }>
  results: Array<{ yearId: string; year: string; term: string; subject: string; assessment: string; score: number | null; maximum: number; absent: boolean }>
}

export function academicSubjectTotals(history: AcademicHistory, bands: GradeBand[]) {
  const grouped = new Map<string, { year: string; term: string; subject: string; earned: number; maximum: number }>()
  for (const item of history.results) {
    const key = `${item.yearId}|${item.term}|${item.subject}`
    const row = grouped.get(key) ?? { year: item.year, term: item.term, subject: item.subject, earned: 0, maximum: 0 }
    row.earned += item.absent ? 0 : Number(item.score ?? 0)
    row.maximum += Number(item.maximum)
    grouped.set(key, row)
  }
  return [...grouped.values()].map((item) => {
    const percentage = item.maximum ? Math.round(1000 * item.earned / item.maximum) / 10 : 0
    return { ...item, percentage, grade: gradeFor(percentage, bands) }
  })
}

export async function downloadTranscriptPdf(history: AcademicHistory, bands: GradeBand[]) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' })
  pdf.setFontSize(17); pdf.text(history.school || 'School', 14, 18)
  pdf.setFontSize(12); pdf.text('Academic Transcript', 14, 27)
  pdf.setFontSize(10); pdf.text(`Student: ${history.name}  ·  ID: ${history.studentId}`, 14, 36)
  autoTable(pdf, { startY: 44, head: [['Academic year', 'Class', 'Section', 'Campus']],
    body: history.placements.map((item) => [item.year, item.className, item.section, item.campus]),
    theme: 'grid', margin: { left: 14, right: 14 }, styles: { fontSize: 9 } })
  const top = (pdf as typeof pdf & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 60
  autoTable(pdf, { startY: top + 10, head: [['Academic year', 'Term', 'Subject', 'Marks', 'Percent', 'Grade']],
    body: academicSubjectTotals(history, bands).map((item) => [item.year, item.term, item.subject, `${item.earned} / ${item.maximum}`, `${item.percentage}%`, item.grade]),
    theme: 'grid', margin: { left: 14, right: 14 }, styles: { fontSize: 9 } })
  const pages = pdf.getNumberOfPages()
  for (let page = 1; page <= pages; page += 1) { pdf.setPage(page); pdf.setFontSize(8); pdf.text(`Published results · Generated ${new Date().toLocaleDateString()} · Page ${page} of ${pages}`, 14, 285) }
  pdf.save(`transcript-${history.studentId}.pdf`)
}
