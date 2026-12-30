import type { Hand, HandPoint } from './gesture'

export interface Landmark {
  x: number
  y: number
  z: number
  visibility: number
}

export interface Subject extends HandPoint {
  label: string
  w: number
  h: number
  confidence: number
}

export interface HeadPose extends HandPoint {
  span: number
  roll: number
  turn: number
}

export interface Pose {
  head?: HeadPose
  subjects?: Subject[]
  tip?: HandPoint
  hands?: Hand[]
  landmarks: Landmark[]
  aspect: number
}

export interface Reference extends Pose {
  id: string
  name: string
  src: string
  source: 'builtin' | 'personal' | 'web'
  credit?: string
  page?: string
  license?: string
  color?: string
}

export interface Ranking {
  id: string
  score: number
  flipped: boolean
  subject?: Subject
}

export interface MatchOptions {
  face: boolean
  hands: boolean
}
