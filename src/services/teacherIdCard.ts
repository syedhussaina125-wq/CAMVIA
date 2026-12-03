import type { TeacherCard } from './teacherCards'

const width = 540
const height = 856
const blue = '#1f3784'
const ink = '#14234c'
const pale = '#edf5ff'

function surface() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Card preview is unavailable.')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  return { canvas, context }
}
function drawText(context: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color = ink, bold = false) {
  context.fillStyle = color
  context.font = `${bold ? 700 : 400} ${size}px Arial,sans-serif`
  context.fillText(value, x, y, width - x - 44)
}

export async function renderTeacherIdCard(card: TeacherCard) {
  if (!card.token) throw new Error('This teacher does not have an active QR card.')
  const { default: QRCode } = await import('qrcode')
  const front = surface()
  const back = surface()
  const face = front.context
  face.fillStyle = pale
  face.fillRect(0, 0, width, 620)
  face.fillStyle = blue
  face.fillRect(0, 0, width, 16)
  drawText(face, card.school, 42, 76, 32, blue, true)
  drawText(face, 'TEACHER IDENTIFICATION', 42, 120, 22, blue, true)
  face.fillStyle = '#dce8fb'
  face.fillRect(88, 174, 364, 400)
  if (card.photo) {
    const portrait = new Image()
    portrait.src = card.photo
    await portrait.decode()
    face.drawImage(portrait, 88, 174, 364, 400)
  } else drawText(face, card.name.slice(0, 2).toUpperCase(), 203, 400, 90, blue, true)
  drawText(face, card.name, 42, 673, 42, ink, true)
  drawText(face, 'Teacher · ' + (card.campus || 'School'), 42, 735, 25)
  drawText(face, card.staffCode, 42, 805, 27, blue, true)

  const reverse = back.context
  reverse.fillStyle = blue
  reverse.fillRect(0, 0, width, 145)
  drawText(reverse, card.school, 42, 68, 32, '#fff', true)
  drawText(reverse, 'TEACHER ID CARD', 42, 114, 22, '#fff', true)
  drawText(reverse, 'STAFF NUMBER', 42, 211, 22, blue, true)
  drawText(reverse, card.staffCode, 42, 257, 38, ink, true)
  drawText(reverse, 'NAME', 42, 319, 22, blue, true)
  drawText(reverse, card.name, 42, 362, 32, ink, true)
  drawText(reverse, 'CAMPUS', 42, 423, 22, blue, true)
  drawText(reverse, card.campus || card.school, 42, 465, 28)
  const qr = document.createElement('canvas')
  await QRCode.toCanvas(qr, card.token, { width: 260, margin: 4, errorCorrectionLevel: 'M' })
  reverse.drawImage(qr, (width - qr.width) / 2, 491)
  drawText(reverse, 'Scan for staff attendance.', 42, 816, 25)
  return { front: front.canvas.toDataURL('image/png'), back: back.canvas.toDataURL('image/png') }
}

export async function downloadTeacherIdCard(sides: Awaited<ReturnType<typeof renderTeacherIdCard>>, staffCode: string) {
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ unit: 'mm', format: [53.98, 85.6], orientation: 'portrait', compress: true })
  pdf.addImage(sides.front, 'PNG', 0, 0, 53.98, 85.6)
  pdf.addPage()
  pdf.addImage(sides.back, 'PNG', 0, 0, 53.98, 85.6)
  pdf.save(`teacher-id-${staffCode.replace(/[^a-z0-9_-]/gi, '-')}.pdf`)
}
