import { gestures, handSimilarity } from './gesture'
import { motionBetween } from './poseMath'
import type { Pose } from './types'

export type Phase = 'TRACKING' | 'HOLDING' | 'SEARCHING' | 'LOCKED'
export interface StillnessConfig { holdMs: number; threshold: number }

export class StillnessFsm {
  phase: Phase = 'TRACKING'
  progress = 0
  private previous: Pose | null = null
  private anchor: Pose | null = null
  private timestamp = 0
  private stableSince = 0
  private speed = 0
  private movingSince: number | null = null

  constructor(public config: StillnessConfig = { holdMs: 750, threshold: 0.22 }) {}

  reset() {
    this.phase = 'TRACKING'
    this.progress = 0
    this.previous = null
    this.anchor = null
    this.speed = 0
    this.movingSince = null
  }

  search(pose: Pose) {
    this.anchor = pose
    this.phase = 'SEARCHING'
    this.progress = 1
  }

  lock() {
    if (this.phase === 'SEARCHING') this.phase = 'LOCKED'
  }

  update(pose: Pose | null, now: number): Phase {
    if (!pose) {
      if (this.phase === 'TRACKING' || this.phase === 'HOLDING') this.reset()
      return this.phase
    }
    const seconds = (now - this.timestamp) / 1000
    const previous = this.previous
    this.previous = pose
    this.timestamp = now
    if ((this.phase === 'LOCKED' || this.phase === 'SEARCHING') && this.anchor) {
      const handChange = !pose.tip && (this.anchor.hands?.length || pose.hands?.length)
        && handSimilarity(gestures(this.anchor), gestures(pose)) < 0.79
      if (handChange || motionBetween(this.anchor, pose) > (pose.tip ? 0.04 : 0.26)) {
        this.movingSince ??= now
        if (now - this.movingSince >= 140) this.reset()
      } else {
        this.movingSince = null
      }
      return this.phase
    }
    if (!previous || seconds > 0.55 || seconds <= 0) {
      this.speed = 0
      this.phase = 'TRACKING'
      this.progress = 0
      return this.phase
    }
    const handMoved = !pose.tip && previous.hands?.length && pose.hands?.length
      && handSimilarity(gestures(previous), gestures(pose)) < 0.84
    const instant = handMoved ? 1 : motionBetween(previous, pose) / seconds
    const alpha = 1 - Math.exp(-seconds / 0.11)
    this.speed = Number.isFinite(instant) ? this.speed * (1 - alpha) + instant * alpha : this.config.threshold * 2
    const drifted = this.anchor?.tip && pose.tip && motionBetween(this.anchor, pose) > 0.035
    if (this.speed > this.config.threshold || drifted) {
      this.anchor = null
      this.phase = 'TRACKING'
      this.progress = 0
      return this.phase
    }
    if (this.phase === 'TRACKING') {
      this.anchor = pose
      this.stableSince = now
      this.phase = 'HOLDING'
    }
    this.progress = Math.min(1, (now - this.stableSince) / this.config.holdMs)
    if (this.progress === 1) this.search(pose)
    return this.phase
  }
}
