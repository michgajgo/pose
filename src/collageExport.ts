import { isVisible } from './poseMath'
import { imageFromUrl } from './poseTracker'
import type { Pose } from './types'

const edges = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32], [7, 0], [0, 8]]

type Frame = HTMLVideoElement | HTMLImageElement | HTMLCanvasElement
type Fit = 'contain' | 'cover'

export function fitMedia(width: number, height: number, boxWidth: number, boxHeight: number, fit: Fit) {
  const scale = fit === 'cover' ? Math.max(boxWidth / width, boxHeight / height) : Math.min(boxWidth / width, boxHeight / height)
  const w = width * scale
  const h = height * scale
  return { x: (boxWidth - w) / 2, y: (boxHeight - h) / 2, w, h }
}

export function drawSkeleton(ctx: CanvasRenderingContext2D, pose: Pose | null, width: number, height: number, mirror: boolean, fit: Fit, color: string) {
  if (!pose) return
  const crop = fitMedia(pose.aspect, 1, width, height, fit)
  const x = (index: number) => crop.x + (mirror ? 1 - pose.landmarks[index].x : pose.landmarks[index].x) * crop.w
  const y = (index: number) => crop.y + pose.landmarks[index].y * crop.h
  const size = Math.max(1.6, Math.min(width, height) / 150)
  ctx.save()
  ctx.lineCap = 'round'
  for (const [a, b] of edges) {
    if (!isVisible(pose.landmarks[a]) || !isVisible(pose.landmarks[b])) continue
    ctx.beginPath()
    ctx.moveTo(x(a), y(a))
    ctx.lineTo(x(b), y(b))
    ctx.lineWidth = size + 1.6
    ctx.strokeStyle = '#09282090'
    ctx.stroke()
    ctx.lineWidth = size * 0.68
    ctx.strokeStyle = color
    ctx.stroke()
  }
  for (const index of new Set(edges.flat())) {
    if (!isVisible(pose.landmarks[index])) continue
    ctx.beginPath()
    ctx.arc(x(index), y(index), size * 0.84, 0, Math.PI * 2)
    ctx.fillStyle = color
    ctx.fill()
    ctx.lineWidth = 1
    ctx.strokeStyle = '#092820b0'
    ctx.stroke()
  }
  ctx.restore()
}

export function paintOverlay(canvas: HTMLCanvasElement, pose: Pose | null, mirror: boolean, fit: Fit, color: string) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  if (!width || !height) return
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const deviceWidth = Math.round(width * dpr)
  const deviceHeight = Math.round(height * dpr)
  if (canvas.width !== deviceWidth || canvas.height !== deviceHeight) {
    canvas.width = deviceWidth
    canvas.height = deviceHeight
  }
  const ctx = canvas.getContext('2d')!
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, width, height)
  drawSkeleton(ctx, pose, width, height, mirror, fit, color)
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
  frame: Frame
  reference: string
  referenceColor: string
  query: Pose | null
  match: Pose | null
  mirrorCamera: boolean
  mirrorReference: boolean
}) {
  const image = await imageFromUrl(config.reference)
  const canvas = document.createElement('canvas')
  const panel = 720
  canvas.width = panel * 2
  canvas.height = 900
  const ctx = canvas.getContext('2d')!
  paintMedia(ctx, config.frame, panel, canvas.height, config.mirrorCamera, 'cover', '#101c19')
  drawSkeleton(ctx, config.query, panel, canvas.height, config.mirrorCamera, 'cover', '#abf5cf')
  ctx.translate(panel, 0)
  paintMedia(ctx, image, panel, canvas.height, config.mirrorReference, 'contain', config.referenceColor)
  drawSkeleton(ctx, config.match, panel, canvas.height, config.mirrorReference, 'contain', '#e8ffbc')
  const url = URL.createObjectURL(await canvasBlob(canvas))
  const link = document.createElement('a')
  link.download = 'pose-twin-' + new Date().toISOString().slice(0, 10) + '.png'
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 15_000)
}
