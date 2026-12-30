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
    expect(fsm.update(pose(0.3), 1150)).toBe('LOCKED')
    expect(fsm.update(pose(0.3), 1300)).toBe('LOCKED')
    expect(fsm.update(pose(0.3), 1450)).toBe('TRACKING')
    fsm.update(pose(0.3), 1500)
    fsm.update(pose(0.3), 1550)
    fsm.update(pose(0.3), 1800)
    expect(fsm.update(pose(0.3), 2300)).toBe('SEARCHING')
  })

  it('keeps the photo through missing hands, lost joints, zoom and translation', () => {
    const fsm = new StillnessFsm()
    fsm.search({ ...pose(), hands: [Array(21).fill({x: .2, y: .3})] })
    fsm.lock()
    const moved = pose()
    for (const p of moved.landmarks) {
      p.x = p.x * .8 + .23
      p.y = p.y * .8 + .1
    }
    const hidden = pose()
    hidden.landmarks[11].visibility = 0
    for (const [i, input] of [pose(), pose(), moved, moved, hidden, hidden, null, pose()].entries()) {
      expect(fsm.update(input, 350 * i)).toBe('LOCKED')
    }
  })

  it('does not count lost frames as sustained motion or search again after a brief excursion', () => {
    const fsm = new StillnessFsm()
    fsm.search(pose())
    fsm.lock()
    fsm.update(pose(.3), 100)
    fsm.update(null, 150)
    expect(fsm.update(pose(.3), 450)).toBe('LOCKED')
    expect(fsm.update(pose(.3), 800)).toBe('LOCKED')
    expect(fsm.update(pose(.3), 930)).toBe('TRACKING')
    expect(fsm.update(pose(), 1000)).toBe('LOCKED')
    expect(fsm.update(pose(), 1900)).toBe('LOCKED')
  })

  it('stays locked when just one joint jumps or the hips disappear', () => {
    const fsm = new StillnessFsm()
    const base = pose()
    base.landmarks[15].y = 0.85
    fsm.search(base)
    fsm.lock()
    const noisy = pose()
    noisy.landmarks[15].y = 0.08
    noisy.landmarks[23].visibility = 0
    for (let t = 0; t <= 2200; t += 100) expect(fsm.update(noisy, t)).toBe('LOCKED')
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
