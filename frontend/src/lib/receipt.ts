import { Capacitor } from '@capacitor/core'

export interface ReceiptRow {
  label: string
  value: string
}

export interface ReceiptData {
  title: string
  subtitle?: string
  amount: string
  status?: string
  reference: string
  date: string
  rows: ReceiptRow[]
  token?: string | null
  units?: string | null
  tariff?: string | null
  categoryLabel?: string
  tokenHelp?: string
  note?: string
}

const WIDTH = 1080
const HEIGHT = 1560

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(' ')
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line)
      line = word
    } else {
      line = next
    }
  }
  if (line) lines.push(line)
  return lines
}

function safeName(value: string): string {
  return value.replace(/[^a-z0-9_-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase()
}

/** Draw a branded, dynamically sized receipt and return a PNG data URL. */
export async function renderReceiptPng(data: ReceiptData): Promise<string> {
  await document.fonts.ready.catch(() => undefined)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This device cannot create the receipt image.')

  // Measure rows and note first so the canvas can grow for disco-style receipts.
  ctx.font = '700 20px "Manrope Variable", system-ui, sans-serif'
  const rowLines = data.rows.map((row) => wrap(ctx, row.value, 560))
  const rowHeights = rowLines.map((lines) => Math.max(64, 44 + lines.length * 26))
  const rowsTotal = rowHeights.reduce((sum, value) => sum + value, 0)
  const note = data.note ?? 'Sandbox payment. No real biller was credited in this simulation environment.'
  ctx.font = '500 16px "Manrope Variable", system-ui, sans-serif'
  const noteLines = wrap(ctx, note, 900)
  const tokenHeight = data.token ? (data.tokenHelp ? 232 : 168) : 0
  const rowsStart = 588
  const contentBottom = rowsStart + rowsTotal + (data.token ? 22 + tokenHeight : 0) + 24 + noteLines.length * 25
  const footerHeight = 190
  const height = Math.max(1560, Math.ceil(contentBottom + footerHeight))

  canvas.height = height
  const c = canvas.getContext('2d')
  if (!c) throw new Error('This device cannot create the receipt image.')

  c.fillStyle = '#edf2ee'
  c.fillRect(0, 0, WIDTH, height)

  // Card
  c.save()
  c.shadowColor = 'rgba(7, 40, 25, 0.16)'
  c.shadowBlur = 40
  c.shadowOffsetY = 18
  c.fillStyle = '#fffefa'
  roundRect(c, 40, 40, 1000, height - 80, 44)
  c.fill()
  c.restore()

  // Watermark
  c.save()
  c.globalAlpha = 0.035
  c.fillStyle = '#0d7f4a'
  c.font = '800 64px "Manrope Variable", system-ui, sans-serif'
  c.textAlign = 'center'
  c.translate(WIDTH / 2, height / 2)
  c.rotate(-Math.PI / 7)
  c.fillText('BUDGET S-BANK', 0, 0)
  c.restore()

  // Header
  const header = c.createLinearGradient(40, 40, 1040, 400)
  header.addColorStop(0, '#0d7f4a')
  header.addColorStop(0.55, '#06603a')
  header.addColorStop(1, '#043a23')
  c.save()
  roundRect(c, 40, 40, 1000, 380, 44)
  c.clip()
  c.fillStyle = header
  c.fillRect(40, 40, 1000, 380)
  c.fillStyle = 'rgba(255,255,255,0.06)'
  for (let x = 40; x < 1040; x += 46) c.fillRect(x, 40, 1, 380)
  for (let y = 40; y < 420; y += 46) c.fillRect(40, y, 1000, 1)
  c.restore()

  // Logo
  const logo = await loadImage('/brand/budget-save-mark.png')
  c.save()
  c.shadowColor = 'rgba(0,0,0,0.25)'
  c.shadowBlur = 18
  c.fillStyle = '#ffffff'
  roundRect(c, 84, 86, 104, 104, 26)
  c.fill()
  c.restore()
  if (logo) c.drawImage(logo, 98, 100, 76, 76)

  c.textBaseline = 'alphabetic'
  c.fillStyle = '#ffffff'
  c.font = '800 28px "Manrope Variable", system-ui, sans-serif'
  c.fillText('BUDGET S-BANK', 216, 126)
  c.fillStyle = 'rgba(255,255,255,0.55)'
  c.font = '700 16px "Manrope Variable", system-ui, sans-serif'
  c.fillText('OFFICIAL PAYMENT RECEIPT', 216, 158)

  c.fillStyle = 'rgba(255,255,255,0.14)'
  roundRect(c, 806, 84, 194, 42, 21)
  c.fill()
  c.fillStyle = '#8ef0bd'
  c.font = '800 15px "Manrope Variable", system-ui, sans-serif'
  c.fillText('●  ' + (data.status ?? 'COMPLETED').toUpperCase(), 824, 111)

  c.fillStyle = 'rgba(255,255,255,0.55)'
  c.font = '700 16px "Manrope Variable", system-ui, sans-serif'
  c.fillText('AMOUNT PAID', 84, 268)
  c.fillStyle = '#ffffff'
  c.font = '800 66px "Manrope Variable", system-ui, sans-serif'
  c.fillText(data.amount, 80, 344)

  c.textAlign = 'right'
  c.fillStyle = 'rgba(255,255,255,0.5)'
  c.font = '500 17px "Manrope Variable", system-ui, sans-serif'
  c.fillText(data.date, 996, 382)
  c.textAlign = 'left'

  // Merchant
  c.fillStyle = '#17251d'
  c.font = '800 30px "Manrope Variable", system-ui, sans-serif'
  c.fillText(data.title, 84, 486)
  if (data.subtitle) {
    c.fillStyle = '#68766e'
    c.font = '500 19px "Manrope Variable", system-ui, sans-serif'
    wrap(c, data.subtitle, 900).slice(0, 2).forEach((line, index) => c.fillText(line, 84, 520 + index * 28))
  }

  // Rows
  let y = rowsStart
  c.textBaseline = 'middle'
  c.setLineDash([6, 6])
  c.strokeStyle = '#c9d6cd'
  c.lineWidth = 1
  c.beginPath()
  c.moveTo(84, y - 34)
  c.lineTo(996, y - 34)
  c.stroke()
  c.setLineDash([])
  data.rows.forEach((row, index) => {
    const lines = rowLines[index]
    c.fillStyle = '#7a8880'
    c.font = '600 18px "Manrope Variable", system-ui, sans-serif'
    c.fillText(row.label, 84, y + 8)
    c.textAlign = 'right'
    c.fillStyle = '#17251d'
    c.font = '700 20px "Manrope Variable", system-ui, sans-serif'
    lines.forEach((line, lineIndex) => c.fillText(line, 996, y + 8 + lineIndex * 26))
    c.textAlign = 'left'
    y += rowHeights[index]
    if (index < data.rows.length - 1) {
      c.strokeStyle = '#eef3ef'
      c.beginPath()
      c.moveTo(84, y)
      c.lineTo(996, y)
      c.stroke()
    }
  })

  // Token box
  if (data.token) {
    y += 22
    c.fillStyle = '#fbf3dc'
    roundRect(c, 84, y, 912, tokenHeight, 22)
    c.fill()
    c.strokeStyle = 'rgba(230,168,0,0.4)'
    c.lineWidth = 1.5
    roundRect(c, 84, y, 912, tokenHeight, 22)
    c.stroke()
    c.fillStyle = '#8a6500'
    c.font = '800 15px "Manrope Variable", system-ui, sans-serif'
    c.fillText(data.categoryLabel ?? 'PREPAID TOKEN', 112, y + 40)
    c.fillStyle = '#5f4700'
    c.font = '800 30px "Manrope Variable", ui-monospace, monospace'
    c.fillText(data.token, 112, y + 88)
    if (data.units) {
      c.fillStyle = '#8a6500'
      c.font = '600 16px "Manrope Variable", system-ui, sans-serif'
      c.fillText(`${data.units} units${data.tariff ? ` · ₦${Number(data.tariff).toFixed(2)}/kWh` : ''}`, 112, y + 120)
    }
    if (data.tokenHelp) {
      c.fillStyle = '#715200'
      c.font = '500 14px "Manrope Variable", system-ui, sans-serif'
      wrap(c, data.tokenHelp, 850).slice(0, 3).forEach((line, index) => c.fillText(line, 112, y + 150 + index * 22))
    }
    y += tokenHeight
  }

  // Note
  c.fillStyle = '#7a8880'
  c.font = '500 16px "Manrope Variable", system-ui, sans-serif'
  noteLines.forEach((line, index) => c.fillText(line, 84, y + 34 + index * 25))

  // Footer
  const footerY = height - footerHeight
  c.setLineDash([6, 6])
  c.strokeStyle = '#c9d6cd'
  c.beginPath()
  c.moveTo(84, footerY)
  c.lineTo(996, footerY)
  c.stroke()
  c.setLineDash([])
  c.fillStyle = '#17251d'
  c.font = '700 17px "Manrope Variable", system-ui, sans-serif'
  c.fillText('REFERENCE', 84, footerY + 44)
  c.fillStyle = '#68766e'
  c.font = '500 17px "Manrope Variable", ui-monospace, monospace'
  c.fillText(data.reference, 220, footerY + 44)
  c.fillStyle = '#17251d'
  c.font = '700 17px "Manrope Variable", system-ui, sans-serif'
  c.fillText('DATE', 84, footerY + 78)
  c.fillStyle = '#68766e'
  c.font = '500 17px "Manrope Variable", system-ui, sans-serif'
  c.fillText(data.date, 220, footerY + 78)

  c.fillStyle = '#9aa7a0'
  c.font = '600 14px "Manrope Variable", system-ui, sans-serif'
  c.textAlign = 'center'
  c.fillText('Budget S Bank · support@budgets.ng · +234 800 000 0000', WIDTH / 2, height - 42)
  c.textAlign = 'left'

  return canvas.toDataURL('image/png')
}


function dataUrlToBlob(dataUrl: string): Blob {
  const [header, payload] = dataUrl.split(',')
  const mime = header.match(/data:([^;]+)/)?.[1] ?? 'application/octet-stream'
  const binary = atob(payload)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

async function nativeShare(dataUrl: string, name: string, title: string, text: string): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const base64 = dataUrl.split(',')[1]
  const result = await Filesystem.writeFile({ path: name, data: base64, directory: Directory.Cache })
  await Share.share({ title, text, url: result.uri, dialogTitle: 'Share receipt' })
  return true
}

async function webShareOrDownload(dataUrl: string, name: string, type: string, title: string, text: string): Promise<'shared' | 'downloaded'> {
  const blob = dataUrlToBlob(dataUrl)
  const file = new File([blob], name, { type })
  const canOpenShareSheet = typeof navigator !== 'undefined'
    && !navigator.webdriver
    && window.matchMedia('(pointer: coarse)').matches
    && typeof navigator.share === 'function'
    && navigator.canShare?.({ files: [file] })
  if (canOpenShareSheet) {
    try {
      await navigator.share({ files: [file], title, text })
      return 'shared'
    } catch (error) {
      // A dismissed share sheet is not an error; anything else falls back to download.
      if (error instanceof DOMException && error.name === 'AbortError') throw error
    }
  }
  const anchor = document.createElement('a')
  const objectUrl = URL.createObjectURL(blob)
  anchor.href = objectUrl
  anchor.download = name
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000)
  return 'downloaded'
}

/** Share the receipt PNG. On native builds this opens the Android share sheet (WhatsApp, etc.). */
export async function shareReceiptImage(data: ReceiptData): Promise<'shared' | 'downloaded'> {
  const dataUrl = await renderReceiptPng(data)
  const base = `budget-s-receipt-${safeName(data.reference)}`
  const text = `${data.title} · ${data.amount}`
  if (await nativeShare(dataUrl, `${base}.png`, 'Budget S Bank receipt', text)) return 'shared'
  return webShareOrDownload(dataUrl, `${base}.png`, 'image/png', 'Budget S Bank receipt', text)
}

/** Build an A4 PDF of the receipt and share or download it. */
export async function shareReceiptPdf(data: ReceiptData): Promise<'shared' | 'downloaded'> {
  const png = await renderReceiptPng(data)
  const image = await loadImage(png)
  const pdfCanvas = document.createElement('canvas')
  pdfCanvas.width = WIDTH
  pdfCanvas.height = HEIGHT
  const pdfContext = pdfCanvas.getContext('2d')
  if (!pdfContext || !image) throw new Error('Could not prepare the PDF receipt.')
  pdfContext.fillStyle = '#ffffff'
  pdfContext.fillRect(0, 0, WIDTH, HEIGHT)
  pdfContext.drawImage(image, 0, 0, WIDTH, HEIGHT)
  const jpeg = pdfCanvas.toDataURL('image/jpeg', 0.9)
  const { jsPDF } = await import('jspdf')
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const margin = 20
  const width = 210 - margin * 2
  const height = image ? width * (image.height / image.width) : width * (HEIGHT / WIDTH)
  pdf.addImage(jpeg, 'JPEG', margin, 15, width, height)
  const dataUri = pdf.output('datauristring') as string
  const base = `budget-s-receipt-${safeName(data.reference)}`
  const text = `${data.title} · ${data.amount}`
  if (await nativeShare(dataUri, `${base}.pdf`, 'Budget S Bank receipt', text)) return 'shared'
  return webShareOrDownload(dataUri, `${base}.pdf`, 'application/pdf', 'Budget S Bank receipt', text)
}
