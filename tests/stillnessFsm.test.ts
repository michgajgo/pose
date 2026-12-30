import { describe, expect, it } from 'vitest'
import { StillnessFsm } from '../src/stillnessFsm'
import type { Pose } from '../src/types'

function pose(offset = 0): Pose {
  return {
    aspect: 1,
    landmarks: Array.from({ length: 33 }, (_, index) => ({
      x: index % 2 ? 0.38 : 0.62,
      y: index < 23 ? 0.3 + offset : 0.6,
      z: 0,
      visibility: 1,
    })),
  }
}

describe('automatic search', () => {
  it('tracks, holds for 750 ms, searches, locks, and tracks upon sustained motion', () => {
    const fsm = new StillnessFsm()
    expect(fsm.update(pose(), 0)).toBe('TRACKING')
    expect(fsm.update(pose(), 50)).toBe('HOLDING')
    for (let time = 100; time < 800; time += 50) expect(fsm.update(pose(), time)).toBe('HOLDING')
    expect(fsm.update(pose(), 800)).toBe('SEARCHING')
    fsm.lock()
    expect(fsm.update(pose(), 900)).toBe('LOCKED')
    expect(fsm.update(pose(0.3), 1000)).toBe('LOCKED')
    expect(fsm.update(pose(0.3), 1150)).toBe('TRACKING')
  })

  it('discards a partial hold after detection is lost', () => {
    const fsm = new StillnessFsm()
    fsm.update(pose(), 0)
    expect(fsm.update(pose(), 50)).toBe('HOLDING')
    expect(fsm.update(null, 100)).toBe('TRACKING')
    expect(fsm.progress).toBe(0)
  })

  it('accepts manual search and returns to tracking on reset', () => {
    const fsm = new StillnessFsm()
    fsm.search(pose())
    expect(fsm.phase).toBe('SEARCHING')
    fsm.lock()
    expect(fsm.phase).toBe('LOCKED')
    fsm.reset()
    expect(fsm.phase).toBe('TRACKING')
  })

  it('respects custom hold time', () => {
    const fsm = new StillnessFsm({ holdMs: 400, threshold: .22 })
    fsm.update(pose(), 0)
    fsm.update(pose(), 40)
    fsm.update(pose(), 260)
    expect(fsm.update(pose(), 439)).toBe('HOLDING')
    expect(fsm.update(pose(), 440)).toBe('SEARCHING')
  })
})
