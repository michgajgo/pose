import { describe, expect, it } from 'vitest'
import { placePhoto, positionMatch, screenTip } from '../src/positionMatch'
import { StillnessFsm } from '../src/stillnessFsm'

const portrait = { aspect: 1, hands: [Array.from({length: 21}, () => ({ x: 0.4, y: 0.2 }))], landmarks: [] }
const cup = { label: 'cup', x: 0.25, y: 0.2, w: 0.1, h: 0.15, confidence: 0.9 }
const person = { ...cup, label: 'person', x: 0.7, y: 0.7 }
const picture = { id: 'example', subjects: [cup, person] }

describe('hand position mode', () => {
  it('maps the visible camera fingertip through crop and mirror', () => {
    expect(screenTip(portrait, 0.5, false)?.x).toBeCloseTo(0.3)
    expect(screenTip(portrait, 0.5, true)?.x).toBeCloseTo(0.7)
    expect(screenTip(portrait, 0.5, true)?.y).toBeCloseTo(0.2)
    expect(screenTip(portrait, 2, true)).toBeUndefined()
  })

  it('selects the closest person or object regardless of hand shape in the photo', () => {
    expect(positionMatch(picture, cup, 'all')?.subject).toBe(cup)
    expect(positionMatch(picture, person, 'all')?.subject).toBe(person)
    expect(positionMatch(picture, cup, 'person')?.subject).toBe(person)
    expect(positionMatch(picture, person, 'object')?.subject).toBe(cup)
    expect(positionMatch({id: 'empty'}, cup, 'all')).toBeUndefined()
  })

  it('places the subject center at the target pixel on every panel size', () => {
    for (const [w,h] of [[195,844],[512,768],[960,540]]) {
      const target = { x: 0.9, y: 0.13 }
      const rect = placePhoto(1.5, cup, target, w, h)
      expect(rect.x + rect.w * cup.x).toBeCloseTo(w * target.x)
      expect(rect.y + rect.h * cup.y).toBeCloseTo(h * target.y)
      expect(rect.w / rect.h).toBeCloseTo(1.5)
    }
  })

  it('unlocks when the tip moves even if the gesture stays the same', () => {
    const fsm = new StillnessFsm()
    fsm.search({ ...portrait, tip: {x: 0.3, y: 0.2} })
    fsm.lock()
    const moved = { ...portrait, tip: {x: 0.38, y: 0.2} }
    fsm.update(moved, 100)
    expect(fsm.update(moved, 300)).toBe('TRACKING')
  })
})
