import { describe, expect, it } from 'vitest'
import { flip, normalizePose, similarity } from '../src/poseMath'
import type { Landmark, Pose } from '../src/types'

const point = (x: number, y: number, visibility = 1): Landmark => ({ x, y, z: 0, visibility })

function stance(): Pose {
  const landmarks = Array.from({ length: 33 }, () => point(0.5, 0.5, 0))
  const positions: Array<[number, number, number]> = [
    [0, .5, .18], [7, .53, .18], [8, .47, .18],
    [11, .57, .3], [12, .43, .3], [13, .68, .22], [14, .33, .48],
    [15, .78, .09], [16, .27, .39], [23, .55, .49], [24, .45, .49],
    [25, .66, .64], [26, .34, .66], [27, .73, .85], [28, .31, .89],
    [29, .72, .86], [30, .32, .90], [31, .76, .88], [32, .29, .91],
  ]
  for (const [index, x, y] of positions) landmarks[index] = point(x, y)
  return { aspect: 4 / 3, landmarks }
}

describe('pose similarity', () => {
  it('scores identical poses at least 98%', () => {
    expect(similarity(stance(), stance()).score).toBeGreaterThanOrEqual(98)
  })

  it('recognizes an asymmetric mirrored pose at 95% or higher', () => {
    const result = similarity(stance(), flip(stance()))
    expect(result.score).toBeGreaterThanOrEqual(95)
    expect(result.flipped).toBe(true)
  })

  it('ignores scale and translation', () => {
    const original = stance()
    const different = { ...original, landmarks: original.landmarks.map(p => ({ ...p, x: p.x * .62 + .23, y: p.y * .62 + .28 })) }
    expect(similarity(original, different).score).toBeGreaterThanOrEqual(95)
  })

  it('scores a pose with opposing arm and leg directions below 55%', () => {
    const original = stance()
    const different = stance()
    const positions: Array<[number, number, number]> = [
      [13, .54, .47], [15, .45, .59], [14, .48, .20], [16, .60, .13],
      [25, .47, .37], [27, .42, .50], [26, .55, .37], [28, .64, .49],
      [29, .41, .49], [30, .63, .49], [31, .40, .48], [32, .66, .49],
    ]
    for (const [index, x, y] of positions) different.landmarks[index] = point(x, y)
    expect(similarity(original, different).score).toBeLessThan(55)
  })

  it('automatically compares upper body when legs are outside the frame', () => {
    const full = stance()
    const upper = stance()
    upper.landmarks.slice(23).forEach(p => { p.visibility = .18 })
    expect(normalizePose(full)?.upperBodyOnly).toBe(false)
    expect(normalizePose(upper)?.upperBodyOnly).toBe(true)
    expect(similarity(full, upper).score).toBeGreaterThanOrEqual(95)
  })

  it('excludes an unreliable wrist and renormalizes visible weights', () => {
    const full = stance()
    const noisy = stance()
    noisy.landmarks[15] = point(.04, .98, .1)
    expect(similarity(full, noisy).score).toBeGreaterThanOrEqual(98)
  })
})
