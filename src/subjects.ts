import { isPerson } from './positionMatch'
import { FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision'
import { asset, inferPhoto } from './poseTracker'
import type { Pose, Subject } from './types'

let detector: Promise<ObjectDetector> | undefined

async function loadDetector() {
  const wasm = await FilesetResolver.forVisionTasks(asset('vision'))
  return ObjectDetector.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: asset('models/objects.tflite'), delegate: 'CPU' },
    runningMode: 'IMAGE', categoryAllowlist: ['person'], scoreThreshold: 0.5, maxResults: 8,
  })
}

export async function detectSubjects(image: HTMLCanvasElement): Promise<Subject[]> {
  detector ??= loadDetector().catch(error => {
    detector = undefined
    throw error
  })
  const result = (await detector).detect(image)
  return result.detections.flatMap(({boundingBox, categories}) => {
    if (!boundingBox || !categories[0]) return []
    const w = boundingBox.width / image.width
    const h = boundingBox.height / image.height
    const x = boundingBox.originX / image.width + w / 2
    const y = boundingBox.originY / image.height + h / 2
    if (w * h < 0.008 || x <= 0 || x >= 1 || y <= 0 || y >= 1) return []
    return [{ label: categories[0].categoryName, confidence: categories[0].score, x, y, w, h }]
  }).filter(isPerson)
}

export async function analyzePhoto(image: HTMLCanvasElement, positionOnly: boolean): Promise<Pose | null> {
  const subjects = await detectSubjects(image).catch(() => [])
  if (!subjects.length) return null
  const pose = positionOnly ? null : await inferPhoto(image, true).catch(() => null)
  return { aspect: image.width / image.height, landmarks: [], ...pose, subjects }
}
