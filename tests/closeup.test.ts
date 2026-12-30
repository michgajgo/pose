import { describe, expect, it } from 'vitest'
import { headGeometry, matchHead } from '../src/headPose'
import { hasTrackablePose, isClosePortrait, motionBetween, similarity } from '../src/poseMath'
import { StillnessFsm } from '../src/stillnessFsm'
import type { Pose } from '../src/types'

function seated(jitter = 0): Pose {
  const landmarks = Array.from({length: 33}, () => ({ x: 0, y: 0, z: 0, visibility: 0 }))
  for (const [i, x, y] of [[0, .5, .53], [11, .7, .72], [12, .3, .72]]) {
    landmarks[i] = { x: x + jitter, y, z: 0, visibility: .95 }
  }
  return { landmarks, aspect: 4/3 }
}

describe('cropped webcam portraits', () => {
  it('accepts only a nose and two shoulders and scores a reference with visible arms', () => {
    const query = seated()
    const candidate = seated()
    candidate.landmarks[13] = {x: .83, y: .86, z: 0, visibility: 1}
    candidate.landmarks[14] = {x: .17, y: .86, z: 0, visibility: 1}
    expect(hasTrackablePose(query)).toBe(true)
    expect(isClosePortrait(query)).toBe(true)
    expect(isClosePortrait(candidate)).toBe(false)
    expect(motionBetween(query, candidate)).toBeCloseTo(0)
    expect(similarity(query, candidate).score).toBeGreaterThan(98)
    const tilted = seated()
    tilted.landmarks[0].x = .68
    expect(similarity(query, tilted).score).toBeLessThan(80)
  })

  it('rejects an empty frame and an isolated shoulder line', () => {
    const empty = seated()
    empty.landmarks[0].visibility = 0
    expect(hasTrackablePose(empty)).toBe(false)
    expect(similarity(empty, seated()).score).toBe(0)
    expect(hasTrackablePose({aspect: 1, landmarks: []})).toBe(false)
  })

  it('locks a seated subject despite small fluctuations at 30 fps', () => {
    const fsm = new StillnessFsm()
    for (let i = 0; i < 35; i++) fsm.update(seated(i % 2 ? .004 : -.004), i * 33)
    expect(fsm.phase).toBe('SEARCHING')
    fsm.lock()
    for (let i = 35; i < 100; i++) fsm.update(seated(i % 2 ? .004 : -.004), i * 33)
    expect(fsm.phase).toBe('LOCKED')
  })

  it('does not trigger a search on a moving subject', () => {
    const fsm = new StillnessFsm()
    for (let i = 0; i < 42; i++) {
      expect(fsm.update(seated(-.2 + i * .01), i * 33)).not.toBe('SEARCHING')
    }
  })

  it('matches head direction with no inferred arms or shoulders', () => {
    const left = {x: .38, y: .4}
    const right = {x: .62, y: .46}
    const head = headGeometry(left, right, {x:.56, y:.53}, 1)!
    const reflected = { ...head, roll: -head.roll, turn: -head.turn }
    expect(matchHead(head, reflected, true)).toEqual({score:100, flipped:true})
    expect(headGeometry(left, left, left, 1)).toBeNull()
    const fsm = new StillnessFsm()
    const face = {head, landmarks: [], aspect: 1}
    for (let i = 0; i < 12; i++) fsm.update(face, i * 100)
    expect(fsm.phase).toBe('SEARCHING')
    fsm.lock()
    expect(fsm.update(null, 1300)).toBe('LOCKED')
    expect(fsm.update(face, 1500)).toBe('LOCKED')
  })
})
