import type { Student } from '../studentData'

const width = 540
const height = 856
const ink = '#142b32'
const green = '#175b4b'
const mint = '#e4f1e9'

function cardSurface() {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Card preview is unavailable.')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, width, height)
  return { canvas, context }
}

function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, size: number, color = ink, bold = false) {
  context.fillStyle = color
  context.font = `${bold ? 700 : 400} ${size}px Arial, sans-serif`
  context.fillText(value, x, y, width - x - 44)
}

export async function renderStudentIdCard(student: Pick<Student, 'id' | 'status' | 'firstName' | 'lastName' | 'className' | 'section' | 'studentId'>, school: string, payload: string, photo: string | null) {
  const { default: QRCode } = await import('qrcode')
  const front = cardSurface()
  const back = cardSurface()
  const name = `${student.firstName} ${student.lastName}`.trim()
  const initials = [student.firstName[0], student.lastName[0]].filter(Boolean).join('').toUpperCase()
  const group = [student.className, student.section].filter(Boolean).join(' · ')
  const face = front.context

  face.fillStyle = mint
  face.fillRect(0, 0, width, 615)
  face.fillStyle = green
  face.fillRect(0, 0, width, 14)
  text(face, school, 44, 73, 34, green, true)
  text(face, 'STUDENT IDENTIFICATION', 44, 117, 21, green, true)
  face.strokeStyle = '#99bea9'
  face.lineWidth = 14
  face.strokeRect(161, 194, 326, 405)
  face.fillStyle = '#c7dfd0'
  face.fillRect(74, 173, 342, 396)

  if (photo) {
    const portrait = new Image()
    portrait.src = photo
    await portrait.decode()
    face.drawImage(portrait, 74, 173, 342, 396)
  } else {
    text(face, initials, 176, 407, 92, green, true)
  }
  text(face, name, 44, 686, 46, ink, true)
  text(face, group, 44, 740, 28)
  text(face, student.studentId, 44, 804, 28, green, true)

  const reverse = back.context
  reverse.fillStyle = green
  reverse.fillRect(0, 0, width, 142)
  text(reverse, school, 44, 64, 34, '#ffffff', true)
  text(reverse, 'STUDENT ID CARD', 44, 111, 22, '#ffffff', true)
  text(reverse, 'STUDENT NUMBER', 44, 205, 22, green, true)
  text(reverse, student.studentId, 44, 247, 35, ink, true)
  text(reverse, 'STUDENT NAME', 44, 301, 22, green, true)
  text(reverse, name, 44, 343, 32, ink, true)
  text(reverse, 'CLASS / SECTION', 44, 397, 22, green, true)
  text(reverse, group, 44, 439, 30)
  const qr = document.createElement('canvas')
  await QRCode.toCanvas(qr, payload, { width: 260, margin: 4, errorCorrectionLevel: 'M' })
  reverse.drawImage(qr, (width - qr.width) / 2, 474)
  text(reverse, 'Present this card when requested.', 44, 798, 25)
  return { front: front.canvas.toDataURL('image/png'), back: back.canvas.toDataURL('image/png') }
}

export async function prepareStudentIdPhoto(file: File): Promise<string> {
  if (file.size > 10 * 1024 * 1024) throw new Error('Choose a photo under 10 MB.')
  const bitmap = await createImageBitmap(file)
  try {
    const { canvas, context } = cardSurface()
    canvas.width = 342
    canvas.height = 396
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    const scale = Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height)
    const sourceWidth = canvas.width / scale
    const sourceHeight = canvas.height / scale
    context.drawImage(bitmap, (bitmap.width - sourceWidth) / 2, (bitmap.height - sourceHeight) / 2,
      sourceWidth, sourceHeight, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    bitmap.close()
  }
}

export async function downloadStudentIdCard(sides: Awaited<ReturnType<typeof renderStudentIdCard>>, studentNumber: string) {
  const { jsPDF } = await import('jspdf')
  const size = { width: 53.98, height: 85.6 }
  const pdf = new jsPDF({ unit: 'mm', format: [size.width, size.height], orientation: 'portrait', compress: true })
  pdf.addImage(sides.front, 'PNG', 0, 0, size.width, size.height)
  pdf.addPage()
  pdf.addImage(sides.back, 'PNG', 0, 0, size.width, size.height)
  pdf.save(`student-id-${studentNumber.replace(/[^a-z0-9_-]/gi, '-')}.pdf`)
}
