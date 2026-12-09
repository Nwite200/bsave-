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
  categoryLabel?: string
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

/** Draw a branded 1080×1560 receipt and return a PNG data URL. */
export async function renderReceiptPng(data: ReceiptData): Promise<string> {
  await document.fonts.ready.catch(() => undefined)
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This device cannot create the receipt image.')

  ctx.fillStyle = '#edf2ee'
  ctx.fillRect(0, 0, WIDTH, HEIGHT)

  // Card
  ctx.save()
  ctx.shadowColor = 'rgba(7, 40, 25, 0.16)'
  ctx.shadowBlur = 40
  ctx.shadowOffsetY = 18
  ctx.fillStyle = '#fffefa'
  roundRect(ctx, 40, 40, 1000, 1480, 44)
  ctx.fill()
  ctx.restore()

  // Header
  const header = ctx.createLinearGradient(40, 40, 1040, 400)
  header.addColorStop(0, '#0d7f4a')
  header.addColorStop(0.55, '#06603a')
  header.addColorStop(1, '#043a23')
  ctx.save()
  roundRect(ctx, 40, 40, 1000, 380, 44)
  ctx.clip()
  ctx.fillStyle = header
  ctx.fillRect(40, 40, 1000, 380)
  ctx.fillStyle = 'rgba(255,255,255,0.06)'
  for (let x = 40; x < 1040; x += 46) ctx.fillRect(x, 40, 1, 380)
  for (let y = 40; y < 420; y += 46) ctx.fillRect(40, y, 1000, 1)
  ctx.restore()

  // Logo plate
  const logo = await loadImage('/brand/budget-save-mark.png')
  ctx.save()
  ctx.shadowColor = 'rgba(0,0,0,0.25)'
  ctx.shadowBlur = 18
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, 84, 86, 104, 104, 26)
  ctx.fill()
  ctx.restore()
  if (logo) ctx.drawImage(logo, 98, 100, 76, 76)

  // Brand
  ctx.textBaseline = 'alphabetic'
  ctx.fillStyle = '#ffffff'
  ctx.font = '800 28px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('BUDGET S-BANK', 216, 126)
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = '700 16px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('OFFICIAL PAYMENT RECEIPT', 216, 158)

  // Status pill
  ctx.fillStyle = 'rgba(255,255,255,0.14)'
  roundRect(ctx, 806, 84, 194, 42, 21)
  ctx.fill()
  ctx.fillStyle = '#8ef0bd'
  ctx.font = '800 15px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('●  ' + (data.status ?? 'COMPLETED').toUpperCase(), 824, 111)

  // Amount
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.font = '700 16px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('AMOUNT PAID', 84, 268)
  ctx.fillStyle = '#ffffff'
  ctx.font = '800 66px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText(data.amount, 80, 344)

  // Merchant
  ctx.fillStyle = '#17251d'
  ctx.font = '800 30px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText(data.title, 84, 486)
  if (data.subtitle) {
    ctx.fillStyle = '#68766e'
    ctx.font = '500 19px "Manrope Variable", system-ui, sans-serif'
    wrap(ctx, data.subtitle, 900).slice(0, 2).forEach((line, index) => ctx.fillText(line, 84, 520 + index * 28))
  }

  // Rows
  let y = 578
  ctx.textBaseline = 'middle'
  for (const row of data.rows) {
    ctx.strokeStyle = '#e9efea'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(84, y - 28)
    ctx.lineTo(996, y - 28)
    ctx.stroke()

    ctx.fillStyle = '#7a8880'
    ctx.font = '600 18px "Manrope Variable", system-ui, sans-serif'
    ctx.fillText(row.label, 84, y + 8)
    ctx.textAlign = 'right'
    ctx.fillStyle = '#17251d'
    ctx.font = '700 20px "Manrope Variable", system-ui, sans-serif'
    ctx.fillText(row.value, 996, y + 8)
    ctx.textAlign = 'left'
    y += 68
  }

  // Token box
  if (data.token) {
    y += 4
    ctx.fillStyle = '#fbf3dc'
    roundRect(ctx, 84, y, 912, 150, 22)
    ctx.fill()
    ctx.strokeStyle = 'rgba(230,168,0,0.35)'
    ctx.lineWidth = 1.5
    roundRect(ctx, 84, y, 912, 150, 22)
    ctx.stroke()
    ctx.fillStyle = '#8a6500'
    ctx.font = '800 15px "Manrope Variable", system-ui, sans-serif'
    ctx.fillText(data.categoryLabel ?? 'PREPAID TOKEN', 112, y + 42)
      ctx.fillStyle = '#5f4700'
    ctx.font = '800 30px "Manrope Variable", ui-monospace, monospace'
    ctx.fillText(data.token, 112, y + 94)
    if (data.units) {
      ctx.fillStyle = '#8a6500'
      ctx.font = '600 16px "Manrope Variable", system-ui, sans-serif'
      ctx.fillText(`${data.units} units`, 112, y + 126)
    }
    y += 178
  }

  // Note
  ctx.fillStyle = '#7a8880'
  ctx.font = '500 16px "Manrope Variable", system-ui, sans-serif'
  const note = data.note ?? 'Sandbox payment. No real biller was credited in this simulation environment.'
  wrap(ctx, note, 900).forEach((line, index) => ctx.fillText(line, 84, y + index * 26))
  y += 60

  // Footer
  ctx.strokeStyle = '#e9efea'
  ctx.beginPath()
  ctx.moveTo(84, 1378)
  ctx.lineTo(996, 1378)
  ctx.stroke()
  ctx.fillStyle = '#17251d'
  ctx.font = '700 17px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('REFERENCE', 84, 1420)
  ctx.fillStyle = '#68766e'
  ctx.font = '500 17px "Manrope Variable", ui-monospace, monospace'
  ctx.fillText(data.reference, 220, 1420)
  ctx.fillStyle = '#17251d'
  ctx.font = '700 17px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText('DATE', 84, 1454)
  ctx.fillStyle = '#68766e'
  ctx.font = '500 17px "Manrope Variable", system-ui, sans-serif'
  ctx.fillText(data.date, 220, 1454)

  ctx.fillStyle = '#9aa7a0'
  ctx.font = '600 14px "Manrope Variable", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('Budget S Bank · support@budgets.ng · +234 800 000 0000', WIDTH / 2, 1508)
  ctx.textAlign = 'left'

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
  const height = width * (HEIGHT / WIDTH)
  pdf.addImage(jpeg, 'JPEG', margin, 15, width, height)
  const dataUri = pdf.output('datauristring') as string
  const base = `budget-s-receipt-${safeName(data.reference)}`
  const text = `${data.title} · ${data.amount}`
  if (await nativeShare(dataUri, `${base}.pdf`, 'Budget S Bank receipt', text)) return 'shared'
  return webShareOrDownload(dataUri, `${base}.pdf`, 'application/pdf', 'Budget S Bank receipt', text)
}
