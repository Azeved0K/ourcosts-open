// Prepara fotos e PDFs no navegador: o servidor recebe só imagens reduzidas e texto, nunca o arquivo original.
export interface Attachment {
  id: string
  name: string
  /** fotos já reduzidas, em data URL */
  images: string[]
  /** texto extraído do PDF */
  text: string
}

export const MAX_ATTACHMENTS = 3
export const MAX_IMAGES = 4
export const ACCEPTED_TYPES = 'image/*,application/pdf'

const MAX_FILE_BYTES = 15 * 1024 * 1024
const MAX_IMAGE_SIDE = 1280
const MAX_IMAGE_CHARS = 900_000
const MAX_PDF_PAGES = 10
const SCANNED_PDF_PAGES = 3
const MIN_PDF_TEXT_CHARS = 40
const MAX_PDF_TEXT_CHARS = 10_000

/** Reduz a imagem e devolve JPEG em data URL; se ficar grande demais, comprime mais. */
async function shrinkImage(source: ImageBitmap | HTMLCanvasElement): Promise<string> {
  const longest = Math.max(source.width, source.height)
  for (const [side, quality] of [
    [MAX_IMAGE_SIDE, 0.8],
    [1024, 0.65],
    [800, 0.55],
  ] as const) {
    const scale = Math.min(1, side / longest)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(source.width * scale)
    canvas.height = Math.round(source.height * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Não foi possível processar a imagem neste navegador.')
    // JPEG não tem transparência: o fundo vira a cor de papel do token
    const paper = getComputedStyle(document.documentElement).getPropertyValue('--scan-paper').trim()
    if (paper) {
      context.fillStyle = paper
      context.fillRect(0, 0, canvas.width, canvas.height)
    }
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length <= MAX_IMAGE_CHARS) return url
  }
  throw new Error('A imagem é grande demais, mesmo reduzida. Tente uma foto menor.')
}

async function readImage(file: File): Promise<Attachment> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(`Não consegui abrir a imagem "${file.name}".`)
  }
  const image = await shrinkImage(bitmap)
  bitmap.close()
  return { id: crypto.randomUUID(), name: file.name, images: [image], text: '' }
}

/** Lê o texto do PDF; se for escaneado (sem texto), manda as primeiras páginas como imagem. */
async function readPdf(file: File): Promise<Attachment> {
  // a biblioteca só carrega quando alguém anexa um PDF
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default

  let document: Awaited<ReturnType<typeof pdfjs.getDocument>['promise']>
  try {
    document = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise
  } catch {
    throw new Error(`Não consegui abrir o PDF "${file.name}".`)
  }

  const pages = Math.min(document.numPages, MAX_PDF_PAGES)
  const chunks: string[] = []
  for (let number = 1; number <= pages; number++) {
    const content = await (await document.getPage(number)).getTextContent()
    chunks.push(content.items.map((item) => ('str' in item ? item.str : '')).join(' '))
  }
  const text = chunks
    .join('\n')
    .replace(/[ \t]+/g, ' ')
    .trim()
  if (text.length >= MIN_PDF_TEXT_CHARS) {
    return { id: crypto.randomUUID(), name: file.name, images: [], text: text.slice(0, MAX_PDF_TEXT_CHARS) }
  }

  const images: string[] = []
  for (let number = 1; number <= Math.min(document.numPages, SCANNED_PDF_PAGES); number++) {
    const page = await document.getPage(number)
    const viewport = page.getViewport({ scale: 1.5 })
    const canvas = window.document.createElement('canvas')
    canvas.width = viewport.width
    canvas.height = viewport.height
    await page.render({ canvas, viewport }).promise
    images.push(await shrinkImage(canvas))
  }
  return { id: crypto.randomUUID(), name: file.name, images, text: '' }
}

export async function prepareAttachment(file: File): Promise<Attachment> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`"${file.name}" passa de 15 MB.`)
  if (file.type === 'application/pdf') return readPdf(file)
  if (file.type.startsWith('image/')) return readImage(file)
  throw new Error(`"${file.name}" não é uma imagem nem um PDF.`)
}
