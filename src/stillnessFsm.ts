import { motionBetween } from './poseMath'
import type { Pose } from './types'

export type Phase = 'TRACKING' | 'HOLDING' | 'SEARCHING' | 'LOCKED'
export interface StillnessConfig { holdMs: number; threshold: number }

function differentPose(anchor: Pose, pose: Pose) {
  const motion = motionBetween(anchor, pose, true)
  // A lost joint or an occluded hand is not a change of pose.
  return Number.isFinite(motion) && motion > (anchor.tip ? 0.12 : 0.36)
}

export class StillnessFsm {
  phase: Phase = 'TRACKING'
  progress = 0
  private previous: Pose | null = null
  private anchor: Pose | null = null
  private displayed: Pose | null = null
  private timestamp = 0
  private stableSince = 0
  private speed = 0
  private movingSince: number | null = null
  private changedFrames = 0

  constructor(public config: StillnessConfig = { holdMs: 750, threshold: 0.22 }) {}

  reset() {
    this.displayed = null
    this.track()
  }

  private track() {
    this.phase = 'TRACKING'
    this.progress = 0
    this.previous = null
    this.anchor = null
    this.speed = 0
    this.movingSince = null
  }

  search(pose: Pose) {
    this.anchor = pose
    this.movingSince = null
    this.phase = 'SEARCHING'
    this.progress = 1
  }

  lock() {
    if (this.phase !== 'SEARCHING') return
    this.displayed = this.anchor
    this.phase = 'LOCKED'
  }

  update(pose: Pose | null, now: number): Phase {
    if (!pose) {
      this.movingSince = null
      if (this.phase === 'TRACKING' || this.phase === 'HOLDING') this.track()
      return this.phase
    }
    const seconds = (now - this.timestamp) / 1000
    const previous = this.previous
    this.previous = pose
    this.timestamp = now
    if ((this.phase === 'LOCKED' || this.phase === 'SEARCHING') && this.anchor) {
      if (seconds > 0.55 || seconds <= 0) this.movingSince = null
      if (differentPose(this.anchor, pose)) {
        if (this.movingSince === null) {
          this.movingSince = now
          this.changedFrames = 0
        }
        this.changedFrames++
        if (this.changedFrames >= 3 && now - this.movingSince >= 450) this.track()
      } else {
        this.movingSince = null
      }
      return this.phase
    }
    // Moving away and returning without settling must not rerun the same search.
    if (this.displayed && !differentPose(this.displayed, pose)) {
      this.anchor = this.displayed
      this.phase = 'LOCKED'
      this.progress = 1
      return this.phase
    }
    if (!previous || seconds > 0.55 || seconds <= 0) {
      this.speed = 0
      this.phase = 'TRACKING'
      this.progress = 0
      return this.phase
    }
    const instant = motionBetween(previous, pose) / seconds
    const alpha = 1 - Math.exp(-seconds / 0.11)
    this.speed = Number.isFinite(instant) ? this.speed * (1 - alpha) + instant * alpha : this.config.threshold * 2
    const drifted = this.anchor && motionBetween(this.anchor, pose) > (pose.tip ? 0.035 : 0.16)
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
