import { gestures } from './gesture'
import type { HandPoint } from './gesture'
import type { Pose, Ranking, Subject, SubjectKind } from './types'

// Project the tip through the same centered object-fit: cover crop as the video.
export function screenTip(pose: Pose, panelAspect: number, mirror: boolean): HandPoint | undefined {
  const hands = gestures(pose)
  const finger = hands.find(hand => hand.extended[0] && !hand.extended.slice(1).some(Boolean))
    ?? hands.find(hand => hand.extended[0]) ?? hands[0]
  if (!finger) return
  const x = 0.5 + (finger.x - 0.5) * Math.max(1, pose.aspect / panelAspect)
  const y = 0.5 + (finger.y - 0.5) * Math.max(1, panelAspect / pose.aspect)
  if (x < 0 || x > 1 || y < 0 || y > 1) return
  return { x: mirror ? 1 - x : x, y }
}

export function positionMatch(entry: { id: string; subjects?: Subject[] }, tip: HandPoint, kind: SubjectKind): Ranking | undefined {
  let best: Ranking | undefined
  const subjects = entry.subjects ?? []
  const dominant = Math.max(0, ...subjects.map(box => box.w * box.h * box.confidence))
  for (const subject of subjects) {
    // Ignore small background detections and uncertain labels.
    if (subject.confidence < 0.54 || subject.w * subject.h * subject.confidence < dominant * 0.24) continue
    const person = subject.label === 'person'
    if ((kind === 'person' && !person) || (kind === 'object' && person)) continue
    const gap = Math.hypot(tip.x - subject.x, tip.y - subject.y)
    // Favour natural composition, with confidence breaking near ties.
    const score = 100 * Math.exp(-3 * gap) * (0.75 + 0.25 * subject.confidence)
    if (!best || score > best.score) best = { id: entry.id, score, flipped: false, subject }
  }
  return best
}

// Use a uniform scale. Limit cropping of the selected subject near the edges.
export function placePhoto(aspect: number, subject: Subject, tip: HandPoint, width: number, height: number) {
  const cover = Math.max(width / aspect, height)
  const contain = Math.min(width / aspect, height)
  const availableWidth = width * Math.max(0.25, Math.min(tip.x, 1 - tip.x) * 2)
  const availableHeight = height * Math.max(0.25, Math.min(tip.y, 1 - tip.y) * 2)
  const fit = Math.min(availableWidth / (subject.w * aspect), availableHeight / subject.h)
  const h = Math.min(cover, Math.max(contain * 0.6, fit))
  const w = h * aspect
  return { w, h, x: width * tip.x - w * subject.x, y: height * tip.y - h * subject.y }
}
