import { expect, it } from 'vitest'
import { gestures, handSimilarity, searchTerms } from '../src/gesture'
import { flip } from '../src/poseMath'
import { StillnessFsm } from '../src/stillnessFsm'
import type { Pose } from '../src/types'

function point(dx: number, dy: number, x = 0.5): Pose {
  const hand = Array.from({ length: 21 }, () => ({ x, y: 0.5 }))
  for (const i of [5, 6, 7, 8]) {
    hand[i] = { x: x + (i - 4) * dx, y: 0.5 + (i - 4) * dy }
  }
  return { aspect: 1, landmarks: [], hands: [hand] }
}

it('detects pointing from finger joints with horizontal reflection', () => {
  const right = point(0.04, 0)
  expect(searchTerms(right, true)).toBe('person pointing right')
  expect(searchTerms(flip(right), true)).toBe('person pointing left')
  expect(searchTerms(point(0, -0.05), true)).toBe('person pointing up')
  expect(searchTerms(point(0, 0.05), true)).toBe('person pointing down')
})

it('prefers matching finger position and direction without a visible torso', () => {
  const query = gestures(point(0.05, 0))
  expect(handSimilarity(query, query)).toBeCloseTo(1)
  expect(handSimilarity(query, gestures(point(-0.05, 0)))).toBeLessThan(0.5)
  expect(handSimilarity(query, gestures(point(0.05, 0, 0.1)))).toBeLessThan(0.8)
})

it('unlocks after a sustained finger direction change', () => {
  const fsm = new StillnessFsm()
  fsm.search(point(0.04, 0))
  fsm.lock()
  fsm.update(point(0, 0.04), 250)
  expect(fsm.update(point(0, 0.04), 450)).toBe('LOCKED')
  expect(fsm.update(point(0, 0.04), 720)).toBe('TRACKING')
})
