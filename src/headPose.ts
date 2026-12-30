import type { HeadPose, Pose } from './types'
import type { HandPoint } from './gesture'

// Only orientation and screen geometry. No face image or identity descriptor.
export function headGeometry(eyeA: HandPoint, eyeB: HandPoint, nose: HandPoint, aspect: number): HeadPose | null {
  const [left, right] = eyeA.x < eyeB.x ? [eyeA, eyeB] : [eyeB, eyeA]
  const dx = (right.x - left.x) * aspect
  const dy = right.y - left.y
  const span = Math.hypot(dx, dy)
  if (span < 0.012) return null
  const x = (right.x + left.x) * 0.5
  const y = (right.y + left.y) * 0.5
  const turn = ((nose.x - x) * aspect * dx + (nose.y - y) * dy) / (span * span)
  if (!Number.isFinite(turn) || Math.abs(turn) > 1.25) return null
  return { x, y, span, roll: Math.atan2(dy, dx), turn }
}

export function getHead(pose: Pose) {
  if (pose.head) return pose.head
  const [a, b, nose] = [pose.landmarks[2], pose.landmarks[5], pose.landmarks[0]]
  if (![a,b,nose].every(p => p?.visibility >= 0.52)) return null
  return headGeometry(a, b, nose, pose.aspect)
}

export function headMotion(a: Pose, b: Pose, shapeOnly: boolean) {
  const first = getHead(a)
  const second = getHead(b)
  if (!first || !second) return Infinity
  const orientation = Math.hypot(first.roll - second.roll, first.turn - second.turn)
  if (shapeOnly) return orientation
  const drift = Math.hypot((first.x - second.x) * a.aspect, first.y - second.y)
  return Math.max(orientation * 0.25, drift / Math.max(0.15, first.span * 3))
}

export function matchHead(query: HeadPose, candidate: HeadPose, useTilt: boolean, allowMirror = true) {
  const score = (sign: number) => {
    const tilt = useTilt ? (query.roll - sign * candidate.roll) / 0.45 : 0
    const turn = (query.turn - sign * candidate.turn) / 0.45
    const framing = Math.min(1, candidate.span / 0.1)
    return 100 * Math.exp(-0.5 * (tilt * tilt + turn * turn)) * (0.76 + 0.24 * framing)
  }
  const normal = score(1)
  const mirrored = allowMirror ? score(-1) : 0
  return { score: Math.max(normal, mirrored), flipped: mirrored > normal }
}
