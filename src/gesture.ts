import type { Pose } from './types'

export interface HandPoint { x: number; y: number }
export type Hand = HandPoint[]

interface Gesture {
  x: number
  y: number
  angle: number
  extended: boolean[]
}

function describe(hand: Hand, aspect: number): Gesture {
  const length = (a: number, b: number) => Math.hypot(
    (hand[a].x - hand[b].x) * aspect, hand[a].y - hand[b].y,
  )
  const extended = [8, 12, 16, 20].map(tip =>
    length(tip, 0) > length(tip - 2, 0) * 1.12 &&
    length(tip, tip - 3) > length(tip - 2, tip - 3) * 1.35,
  )
  const tip = hand[8]
  return {
    x: tip.x, y: tip.y, extended,
    angle: Math.atan2(tip.y - hand[5].y, (tip.x - hand[5].x) * aspect),
  }
}

export function gestures(pose: Pose) {
  return (pose.hands ?? []).filter(hand => hand.length === 21).map(hand => describe(hand, pose.aspect))
}

function pointing(hand: Gesture) {
  return hand.extended[0] && !hand.extended.slice(1).some(Boolean)
}

function agreement(a: Gesture, b: Gesture) {
  const direction = (1 + Math.cos(a.angle - b.angle)) / 2
  const location = Math.exp(-((a.x - b.x) ** 2 + (a.y - b.y) ** 2) / 0.085)
  const shape = a.extended.filter((extended, i) => extended === b.extended[i]).length / 4
  if (pointing(a)) return (0.48 * direction ** 2 + 0.32 * location + 0.2 * shape) * (pointing(b) ? 1 : 0.6)
  return 0.25 * direction + 0.35 * location + 0.4 * shape
}

export function handSimilarity(query: Gesture[], target: Gesture[]) {
  if (!query.length || !target.length) return 0
  const [first, second] = query
  const [left, right] = target
  if (second && right) {
    return Math.max(agreement(first, left) + agreement(second, right), agreement(first, right) + agreement(second, left)) / 2
  }
  return Math.max(...query.flatMap(a => target.map(b => agreement(a, b)))) * (query.length === target.length ? 1 : 0.82)
}

export function searchTerms(pose: Pose, useHands: boolean) {
  const hands = useHands ? gestures(pose) : []
  const finger = hands.find(pointing)
  if (finger) {
    const degrees = Math.round(finger.angle / (Math.PI / 4))
    const direction = ['right', 'down', 'down', 'down', 'left', 'up', 'up', 'up'][(degrees + 8) % 8]
    return 'person pointing ' + direction
  }
  if (hands.some(hand => hand.extended.join() === 'true,true,false,false')) return 'person victory sign'
  if (hands.some(hand => hand.extended.every(Boolean))) return 'person waving hand'
  if (!pose.landmarks.length) return 'person gesturing'
  const p = pose.landmarks
  const up = [15, 16].filter(i => p[i].visibility > 0.5 && p[i].y < p[i - 4].y - 0.05)
  if (up.length === 2) return 'arms raised victory'
  if (up.length) return 'person raising hand'
  if ([15, 16].every(i => p[i].visibility > 0.5 && Math.abs(p[i].x - p[i - 4].x) > 0.15)) return 'arms outstretched'
  if (p[25].visibility > 0.5 && p[26].visibility > 0.5) {
    if (Math.abs(p[25].y - p[26].y) > 0.12) return 'running athlete'
    if (Math.abs(p[25].x - p[26].x) > 0.27) return 'fitness lunge'
    return 'standing athlete'
  }
  return 'portrait arms crossed'
}
