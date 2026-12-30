import { describe, expect, it } from 'vitest'
import { placePhoto, positionMatch, screenTip } from '../src/positionMatch'
import { StillnessFsm } from '../src/stillnessFsm'

const portrait = { aspect: 1, hands: [Array.from({length: 21}, () => ({ x: 0.4, y: 0.2 }))], landmarks: [] }
const cup = { label: 'cup', x: 0.25, y: 0.2, w: 0.1, h: 0.15, confidence: 0.9 }
const person = { ...cup, label: 'person', x: 0.7, y: 0.7, w: 0.4, h: 0.55 }
const picture = { id: 'example', subjects: [cup, person] }

describe('hand position mode', () => {
  it('maps the visible camera fingertip through crop and mirror', () => {
    expect(screenTip(portrait, 0.5, false)?.x).toBeCloseTo(0.3)
    expect(screenTip(portrait, 0.5, true)?.x).toBeCloseTo(0.7)
    expect(screenTip(portrait, 0.5, true)?.y).toBeCloseTo(0.2)
    expect(screenTip(portrait, 2, true)).toBeUndefined()
  })

  it('only selects people even when an object is closer to the tip', () => {
    expect(positionMatch(picture, cup)?.subject).toBe(person)
    expect(positionMatch({id: 'object', subjects: [{...cup, w: 1, h: 1}]}, cup)).toBeUndefined()
    expect(positionMatch({id: 'empty'}, cup)).toBeUndefined()
    expect(positionMatch({id: 'tiny', subjects: [{...person, w: 0.01}]}, cup)).toBeUndefined()
  })

  it('places the subject center at the target pixel on every panel size', () => {
    for (const [w,h] of [[195,844],[512,768],[960,540]]) {
      const target = { x: 0.9, y: 0.13 }
      const rect = placePhoto(1.5, person, target, w, h)
      expect(rect.x + rect.w * person.x).toBeCloseTo(w * target.x)
      expect(rect.y + rect.h * person.y).toBeCloseTo(h * target.y)
      expect(rect.w / rect.h).toBeCloseTo(1.5)
    }
  })

  it('ignores small shifts and hand detector ordering while locked', () => {
    const fsm = new StillnessFsm()
    const tip = {x: 0.4, y: 0.2}
    fsm.search({ ...portrait, tip })
    fsm.lock()
    const other = portrait.hands[0].map(p => ({...p, x: 0.8}))
    for (let t = 0; t < 3000; t += 100) {
      const hands = [other, ...portrait.hands]
      if (t % 200) hands.reverse()
      expect(screenTip({ ...portrait, hands }, 1, false, tip)).toEqual(tip)
      expect(fsm.update({ ...portrait, tip: {x: 0.49, y: 0.21} }, t)).toBe('LOCKED')
    }
  })

  it('unlocks when the tip moves even if the gesture stays the same', () => {
    const fsm = new StillnessFsm()
    fsm.search({ ...portrait, tip: {x: 0.3, y: 0.2} })
    fsm.lock()
    const moved = { ...portrait, tip: {x: 0.55, y: 0.2} }
    fsm.update(moved, 100)
    expect(fsm.update(moved, 300)).toBe('LOCKED')
    expect(fsm.update(moved, 600)).toBe('TRACKING')
    expect(fsm.update({...portrait, tip: {x: 0.32, y: 0.2}}, 700)).toBe('LOCKED')
  })
})
