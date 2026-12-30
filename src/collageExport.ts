import { placePhoto } from './positionMatch'
import type { Subject } from './types'
import type { HandPoint } from './gesture'
import { imageFromUrl } from './poseTracker'

type Frame = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
type Fit = 'contain' | 'cover'

export function fitMedia(width: number, height: number, boxWidth: number, boxHeight: number, fit: Fit) {
  const scale = fit === 'cover' ? Math.max(boxWidth / width, boxHeight / height) : Math.min(boxWidth / width, boxHeight / height)
  const w = width * scale
  const h = height * scale
  return { x: (boxWidth - w) / 2, y: (boxHeight - h) / 2, w, h }
}

function dimensions(media: Frame): [number, number] {
  if (media instanceof HTMLVideoElement) return [media.videoWidth, media.videoHeight]
  if (media instanceof HTMLImageElement) return [media.naturalWidth, media.naturalHeight]
  return [media.width, media.height]
}

function paintMedia(ctx: CanvasRenderingContext2D, media: Frame, width: number, height: number, mirror: boolean, fit: Fit, color: string) {
  const [sourceWidth, sourceHeight] = dimensions(media)
  const { x, y, w, h } = fitMedia(sourceWidth, sourceHeight, width, height, fit)
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  if (mirror) {
    ctx.translate(width, 0)
    ctx.scale(-1, 1)
  }
  ctx.drawImage(media, x, y, w, h)
  ctx.restore()
}

export function snapshot(video: HTMLVideoElement) {
  if (!video.videoWidth || video.readyState < 2) return null
  const canvas = document.createElement('canvas')
  canvas.width = video.videoWidth
  canvas.height = video.videoHeight
  canvas.getContext('2d')!.drawImage(video, 0, 0)
  return canvas
}

export function canvasBlob(canvas: HTMLCanvasElement, type = 'image/png', quality?: number) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('이미지를 저장할 수 없어요.')), type, quality)
  })
}

export async function exportCollage(config: {
  position?: { subject: Subject; tip: HandPoint; aspect: number }
  frame: Frame
  reference: string
  referenceColor: string
  credit?: string
  source?: string
  license?: string
  mirrorCamera: boolean
  mirrorReference: boolean
}) {
  const image = await imageFromUrl(config.reference)
  const canvas = document.createElement('canvas')
  const panel = config.position ? Math.round(1200 * Math.min(1, config.position.aspect)) : 720
  canvas.width = panel * 2
  canvas.height = config.position ? Math.round(panel / config.position.aspect) : 900
  const ctx = canvas.getContext('2d')!
  paintMedia(ctx, config.frame, panel, canvas.height, config.mirrorCamera, 'cover', '#101c19')
  ctx.translate(panel, 0)
  if (config.position) {
    const { subject, tip } = config.position
    const box = placePhoto(image.naturalWidth / image.naturalHeight, subject, tip, panel, canvas.height)
    ctx.beginPath()
    ctx.rect(0, 0, panel, canvas.height)
    ctx.clip()
    ctx.fillStyle = '#f4f4f4'
    ctx.fillRect(0, 0, panel, canvas.height)
    ctx.drawImage(image, box.x, box.y, box.w, box.h)
  } else {
    paintMedia(ctx, image, panel, canvas.height, config.mirrorReference, 'contain', config.referenceColor)
  }
  if (config.credit) {
    const lines = [config.credit, config.source, config.license].filter((line): line is string => Boolean(line))
    ctx.font = '15px sans-serif'
    ctx.fillStyle = '#000b'
    ctx.fillRect(0, canvas.height - lines.length * 20 - 8, panel, lines.length * 20 + 8)
    ctx.fillStyle = 'white'
    lines.forEach((line, i) => ctx.fillText(line, 8, canvas.height - 10 - 20 * (lines.length - i - 1), panel - 16))
  }
  const url = URL.createObjectURL(await canvasBlob(canvas))
  const link = document.createElement('a')
  link.download = 'pose-twin-' + new Date().toISOString().slice(0, 10) + '.png'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 15_000)
}
