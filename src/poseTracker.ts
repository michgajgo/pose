import { headGeometry } from './headPose'
import { FaceDetector, FilesetResolver, HandLandmarker, PoseLandmarker } from '@mediapipe/tasks-vision'
import { distance, hasTrackablePose, isVisible, measurePose } from './poseMath'
import type { Landmark, Pose } from './types'

export const asset = (path: string) => import.meta.env.BASE_URL + path

type Mode = 'VIDEO' | 'IMAGE'
type Device = 'GPU' | 'CPU'
const tracks: Partial<Record<Mode, Promise<PoseLandmarker>>> = {}
let fileset: ReturnType<typeof FilesetResolver.forVisionTasks> | undefined

function visionFiles() {
  return fileset ??= FilesetResolver.forVisionTasks(asset('vision'))
}

let faceDetector: Promise<FaceDetector> | undefined

export function loadFaceDetector() {
  return faceDetector ??= visionFiles().then(wasm => FaceDetector.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: asset('models/face-short.tflite'), delegate: 'CPU' },
    runningMode: 'VIDEO',
    minDetectionConfidence: 0.72,
  }))
}

export function closeUp(detector: FaceDetector, video: HTMLVideoElement, time: number): Pose | null {
  const aspect = video.videoWidth / video.videoHeight
  const heads = detector.detectForVideo(video, time).detections.flatMap(({ keypoints }) => {
    if (keypoints.length < 3) return []
    const head = headGeometry(keypoints[0], keypoints[1], keypoints[2], aspect)
    if (!head || head.span < 0.045) return []
    const priority = head.span / (1 + Math.hypot(head.x - 0.5, head.y - 0.5))
    return [{ head, priority }]
  })
  const best = heads.sort((a,b) => b.priority - a.priority)[0]
  return best ? { head: best.head, aspect, landmarks: [] } : null
}

function efficientModel() {
  const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory
  return (navigator.hardwareConcurrency || 4) < 6 || (memory !== undefined && memory < 6)
}

async function createTracker(mode: Mode, delegate: Device) {
  const lite = efficientModel() || (mode === 'VIDEO' && delegate === 'CPU')
  return PoseLandmarker.createFromOptions(await visionFiles(), {
    baseOptions: { modelAssetPath: asset(lite ? 'models/pose-lite.task' : 'models/pose-full.task'), delegate },
    runningMode: mode,
    numPoses: mode === 'VIDEO' ? 2 : 3,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  })
}

export function getTracker(mode: Mode) {
  const delegate = mode === 'IMAGE' ? 'CPU' : 'GPU'
  return tracks[mode] ??= createTracker(mode, delegate).catch(error => {
    if (delegate === 'GPU') return createTracker(mode, 'CPU')
    throw error
  }).catch(error => {
    delete tracks[mode]
    throw error
  })
}

export async function retryOnCpu(mode: Mode) {
  const old = tracks[mode]
  tracks[mode] = createTracker(mode, 'CPU').catch(error => {
    delete tracks[mode]
    throw error
  })
  void old?.then(tracker => tracker.close(), () => {})
  return tracks[mode]
}

let handStill: Promise<HandLandmarker> | undefined
let handLive: Promise<HandLandmarker> | undefined

function handTracker(mode: Mode) {
  const current = mode === 'IMAGE' ? handStill : handLive
  if (current) return current
  const pending = visionFiles().then(wasm => HandLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: asset('models/hand.task'), delegate: 'CPU' },
    numHands: 2,
    minHandDetectionConfidence: 0.35,
    runningMode: mode,
  })).catch(error => {
    if (mode === 'IMAGE') handStill = undefined
    else handLive = undefined
    throw error
  })
  if (mode === 'IMAGE') handStill = pending
  else handLive = pending
  return pending
}

export function loadHands() {
  return handTracker('VIDEO')
}

function attachHands(pose: Pose, found: Array<Array<{ x: number; y: number; z: number }>>) {
  const remaining = new Set(found)
  for (const [wrist, targets] of [[15, [17, 19, 21]], [16, [18, 20, 22]]] as const) {
    const joint = pose.landmarks[wrist]
    if (!isVisible(joint)) continue
    const best = [...remaining].map(hand => ({ hand, gap: Math.hypot((joint.x - hand[0].x) * pose.aspect, joint.y - hand[0].y) }))
      .sort((a, b) => a.gap - b.gap)[0]
    if (!best || best.gap > 0.095) continue
    remaining.delete(best.hand)
    pose.hands ??= []
    pose.hands.push(best.hand.map(({ x, y }) => ({ x, y })))
    targets.forEach((target, i) => {
      pose.landmarks[target] = { ...best.hand[[20, 8, 4][i]], visibility: joint.visibility }
    })
  }
}

function poseSize(pose: Pose) {
  const { shoulders, scale } = measurePose(pose)!
  const centerDistance = Math.hypot(shoulders.x / pose.aspect - 0.5, shoulders.y - 0.43)
  return scale / (1 + centerDistance)
}

function choosePose(results: Landmark[][], aspect: number) {
  return results.flatMap(landmarks => {
    // PoseLandmarker can extrapolate invisible joints beyond an image edge.
    const pose = { aspect, landmarks: landmarks.map(p =>
      p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1 ? { ...p, visibility: 0 } : p) }
    return hasTrackablePose(pose) ? [pose] : []
  }).sort((a, b) => poseSize(b) - poseSize(a))
}

export class PersonTracker {
  private last: Pose | null = null
  private lastSeen = 0

  reset() {
    this.last = null
  }

  choose(results: Landmark[][], aspect: number, now: number) {
    const choices = choosePose(results, aspect)
    let selected: Pose | null = choices[0] ?? null
    if (this.last && now - this.lastSeen < 650) {
      const prior = measurePose(this.last)!
      const nearest = choices.map(pose => {
        const next = measurePose(pose)!
        return { pose, gap: distance(prior.shoulders, next.shoulders) / prior.scale + Math.abs(Math.log(next.scale / prior.scale)) * 0.45 }
      }).sort((a, b) => a.gap - b.gap)[0]
      selected = nearest?.gap < 1.16 ? nearest.pose : null
    }
    if (selected) {
      this.last = selected
      this.lastSeen = now
    }
    return selected
  }
}

export function enhanceLiveHands(pose: Pose | null, detector: HandLandmarker, video: HTMLVideoElement, time: number) {
  const found = detector.detectForVideo(video, time).landmarks
  if (pose) {
    attachHands(pose, found)
    return pose
  }
  if (!found.length) return null
  return { aspect: video.videoWidth / video.videoHeight, landmarks: [], hands: found }
}

let imageFallback = false

export async function inferPhoto(image: HTMLImageElement | HTMLCanvasElement, hands: boolean) {
  const width = image instanceof HTMLImageElement ? image.naturalWidth : image.width
  const height = image instanceof HTMLImageElement ? image.naturalHeight : image.height
  let tracker = await getTracker('IMAGE')
  // Other import loops can share the CPU recovery in progress.
  let result
  try {
    result = tracker.detect(image)
  } catch (error) {
    if (imageFallback) throw error
    imageFallback = true
    tracker = await retryOnCpu('IMAGE')
    result = tracker.detect(image)
  }
  const best = choosePose(result.landmarks, width / height)[0]
  if (best && hands) {
    try {
      const detector = await handTracker('IMAGE')
      attachHands(best, detector.detect(image).landmarks)
    } catch {
      // PoseLandmarker also provides wrist, thumb, index and pinky points.
    }
  }
  return best ?? null
}

export function openCamera(facingMode: 'user' | 'environment') {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('카메라는 HTTPS 또는 localhost에서 사용할 수 있어요.')
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode, width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
  })
}

export function imageFromUrl(url: string) {
  const image = new Image()
  if (/^https?:/i.test(url)) image.crossOrigin = 'anonymous'
  image.src = url
  return image.decode().then(() => image)
}

export async function downsizePhoto(blob: Blob, limit = 1400) {
  const objectUrl = URL.createObjectURL(blob)
  try {
    const image = await imageFromUrl(objectUrl)
    const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
