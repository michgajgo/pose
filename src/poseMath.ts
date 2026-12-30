import { getHead, headMotion, matchHead } from './headPose'
import { gestures, handSimilarity } from './gesture'
import type { Landmark, MatchOptions, Pose, Ranking } from './types'

const visible = 0.52
const upperJoints = [0, 7, 8, 11, 12, 13, 14, 15, 16, 23, 24]
const lowerJoints = [25, 26, 27, 28, 29, 30, 31, 32]
const fingers = [17, 18, 19, 20, 21, 22]
const pairs = [[1, 4], [2, 5], [3, 6], [7, 8], [9, 10], [11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24], [25, 26], [27, 28], [29, 30], [31, 32]]
const bones = [
  [11, 13, 1.35], [12, 14, 1.35], [13, 15, 1.35], [14, 16, 1.35],
  [23, 25, 1.4], [24, 26, 1.4], [25, 27, 1.4], [26, 28, 1.4],
  [11, 12, 0.55], [23, 24, 0.5], [34, 33, 1.05], [33, 0, 0.7],
  [15, 19, 0.5], [16, 20, 0.5], [17, 21, 0.35], [18, 22, 0.35],
]
const drawnUpper = new Set([0, 7, 8, 11, 12, 13, 14, 15, 16])

export function isVisible(point?: Landmark): point is Landmark {
  return Boolean(point && Number.isFinite(point.x) && Number.isFinite(point.y) && point.visibility >= visible)
}

export function distance(a: Landmark, b: Landmark) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function midpoint(a: Landmark, b: Landmark): Landmark {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0, visibility: Math.min(a.visibility, b.visibility) }
}

export function measurePose(pose: Pose) {
  const points = pose.landmarks.map(point => ({ ...point, x: point.x * pose.aspect }))
  const [left, right, hipLeft, hipRight] = [points[11], points[12], points[23], points[24]]
  if (!isVisible(left) || !isVisible(right)) return null
  const shoulders = midpoint(left, right)
  const hips = hipLeft && hipRight ? midpoint(hipLeft, hipRight) : { ...shoulders, visibility: 0 }
  const shoulderWidth = distance(left, right)
  const torsoLength = isVisible(hips) ? distance(shoulders, hips) : 0
  const scale = Math.max(shoulderWidth, torsoLength, 0.001)
  const upperBodyOnly = !isVisible(hips) || lowerJoints.slice(0, 4).filter(index => isVisible(points[index])).length < 3
  points[33] = shoulders
  points[34] = hips
  return { points, shoulders, hips, scale, upperBodyOnly, shoulderWidth }
}

export function normalizePose(pose: Pose, forceUpper = false) {
  const measured = measurePose(pose)
  if (!measured) return null
  const upperBodyOnly = forceUpper || measured.upperBodyOnly
  const center = upperBodyOnly ? measured.shoulders : measured.hips
  const scale = upperBodyOnly ? Math.max(measured.shoulderWidth, 0.001) : measured.scale
  const points = measured.points.map(point => ({ ...point, x: (point.x - center.x) / scale, y: (point.y - center.y) / scale }))
  return { points, upperBodyOnly }
}

export function flip(pose: Pose): Pose {
  const landmarks = pose.landmarks.map(point => ({ ...point, x: 1 - point.x }))
  for (const [left, right] of pairs) [landmarks[left], landmarks[right]] = [landmarks[right], landmarks[left]]
  const hands = pose.hands?.map(hand => hand.map(({ x, y }) => ({ x: 1 - x, y })))
  return { ...pose, landmarks, hands }
}

const limbPairs = [[11, 13], [12, 14], [13, 15], [14, 16], [23, 25], [24, 26], [25, 27], [26, 28]]

export function isClosePortrait(pose: Pose) {
  if (pose.head) return true
  const p = pose.landmarks
  return isVisible(p[0]) && isVisible(p[11]) && isVisible(p[12])
    && limbPairs.filter(([a, b]) => isVisible(p[a]) && isVisible(p[b])).length < 2
}

export function preparePose(pose: Pose) {
  const full = normalizePose(pose)
  if (!full) return null
  return { portrait: isClosePortrait(pose), head: getHead(pose), hands: gestures(pose), full, upper: full.upperBodyOnly ? full : normalizePose(pose, true)! }
}

type Prepared = NonNullable<ReturnType<typeof preparePose>>

export const defaultMatchOptions: MatchOptions = { face: true, hands: false }

function weightedScore(a: Prepared, b: Prepared, options: MatchOptions): number {
  const upper = a.full.upperBodyOnly || b.full.upperBodyOnly
  const first = (upper ? a.upper : a.full).points
  const second = (upper ? b.upper : b.full).points
  let direction = 0
  let directionWeight = 0
  let position = 0
  let positionWeight = 0
  let articulatedBones = 0
  const joints = upper ? upperJoints.filter(index => drawnUpper.has(index)) : [...upperJoints, ...lowerJoints]
  const allowed = options.hands ? [...joints, ...fingers] : joints
  for (const i of allowed) {
    if (!options.face && i < 11) continue
    if (!isVisible(first[i]) || !isVisible(second[i])) continue
    const weight = i < 11 || fingers.includes(i) || i >= 29 ? 0.45 : 1
    const delta = distance(first[i], second[i])
    position += Math.exp(-(delta * delta) / 0.36) * weight
    positionWeight += weight
  }
  for (const [from, to, weight] of bones) {
    const isArm = to === 13 || to === 14 || to === 15 || to === 16
    const isLeg = to >= 25 && to <= 28
    const isHand = fingers.includes(from) || fingers.includes(to)
    if ((upper && (isLeg || from === 23 || from === 34)) || (!options.face && to === 0) || (!options.hands && isHand)) continue
    const [a1, a2, b1, b2] = [first[from], first[to], second[from], second[to]]
    if (![a1, a2, b1, b2].every(isVisible)) continue
    const divisor = distance(a1, a2) * distance(b1, b2)
    if (divisor < 0.001) continue
    const cosine = ((a2.x - a1.x) * (b2.x - b1.x) + (a2.y - a1.y) * (b2.y - b1.y)) / divisor
    direction += Math.max(0, Math.min(1, cosine)) * weight
    directionWeight += weight
    if (isArm || isLeg) articulatedBones++
  }
  if (!directionWeight || !positionWeight) return 0
  if (articulatedBones < 2) {
    // A shoulder line plus the visible head is sufficient for a seated portrait.
    // Never let a cropped reference win a full-body query on shoulders alone.
    if (!a.portrait || !isVisible(first[0]) || !isVisible(second[0])) return 0
    const shoulder = direction / directionWeight
    const offset = distance(first[0], second[0])
    const neck = Math.exp(-offset * offset / 0.1)
    const orientation = a.head && b.head
      ? matchHead(a.head, b.head, options.face, false).score / 100 : neck
    return 100 * (0.3 * shoulder + 0.4 * neck + 0.3 * orientation)
  }
  const bodyScore = 0.65 * direction / directionWeight + 0.35 * position / positionWeight
  if (!options.hands || !a.hands.length) return 100 * bodyScore
  const handWeight = 0.22
  const gestureScore = handSimilarity(a.hands, b.hands)
  return 100 * (bodyScore * (1 - handWeight) + gestureScore * handWeight)
}

export function prepareCandidate<T extends Pose & { id: string }>(candidate: T) {
  return { id: candidate.id, normal: preparePose(candidate), mirrored: preparePose(flip(candidate)) }
}

export function scorePrepared(query: Prepared, candidate: ReturnType<typeof prepareCandidate>, options: MatchOptions): Ranking {
  const normal = candidate.normal ? weightedScore(query, candidate.normal, options) : 0
  const mirrored = candidate.mirrored ? weightedScore(query, candidate.mirrored, options) : 0
  return { id: candidate.id, score: Math.max(normal, mirrored), flipped: mirrored > normal + 0.0001 }
}

export function similarity(a: Pose, b: Pose, options = defaultMatchOptions) {
  const query = preparePose(a)
  return query ? scorePrepared(query, prepareCandidate({ ...b, id: '' }), options) : { id: '', score: 0, flipped: false }
}

export function hasTrackablePose(pose: Pose) {
  const measured = measurePose(pose)
  if (!measured || measured.shoulderWidth < 0.025) return false
  const nose = measured.points[0]
  if (isVisible(nose) && distance(nose, measured.shoulders) > 0.05 * measured.shoulderWidth) return true
  return limbPairs
    .filter(([a, b]) => isVisible(pose.landmarks[a]) && isVisible(pose.landmarks[b])).length >= 2
}

export function motionBetween(a: Pose, b: Pose, compareShape = false) {
  if (a.tip && b.tip) return Math.hypot(a.tip.x - b.tip.x, a.tip.y - b.tip.y)
  if (a.head || b.head) return headMotion(a, b, compareShape)
  if (!a.landmarks.length || !b.landmarks.length) {
    if (a.landmarks.length !== b.landmarks.length) return Infinity
    return 1 - handSimilarity(gestures(a), gestures(b))
  }
  const first = measurePose(a)
  const second = measurePose(b)
  if (!first || !second) return Infinity
  const upper = first.upperBodyOnly || second.upperBodyOnly
  const portrait = (isClosePortrait(a) || isClosePortrait(b)) && isVisible(first.points[0]) && isVisible(second.points[0])
  const indices = portrait ? [0, 2, 5, 7, 8, 11, 12] : upper ? [11, 12, 13, 14, 15, 16] : [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]
  const scale = (first.scale + second.scale) / 2
  // During a lock, compare the posture independently of camera translation and zoom.
  const commonTorso = isVisible(first.hips) && isVisible(second.hips)
  const relative = (body: NonNullable<typeof first>, i: number) => ({
    ...body.points[i],
    x: (body.points[i].x - body.shoulders.x) / (commonTorso ? body.scale : Math.max(body.shoulderWidth, 0.001)),
    y: (body.points[i].y - body.shoulders.y) / (commonTorso ? body.scale : Math.max(body.shoulderWidth, 0.001)),
  })
  const distances = indices.filter(i => isVisible(first.points[i]) && isVisible(second.points[i]))
    .map(i => compareShape ? distance(relative(first, i), relative(second, i))
      : distance(first.points[i], second.points[i]) / scale)
  if (distances.length < (portrait ? 3 : 4)) return Infinity
  // Ignore an isolated jump in one estimated joint unless other joints also move.
  if (compareShape) {
    distances.sort((x, y) => y - x)
    return 0.3 * Math.min(1, distances[0]) + 0.7 * distances[1]
  }
  const mean = distances.reduce((sum, value) => sum + value, 0) / distances.length
  return mean * 0.7 + Math.max(...distances) * 0.3
}

export function poseHint(query: Pose, target: Pose, flipped: boolean, options: MatchOptions) {
  if (query.head) return '얼굴만 보여서 머리 방향과 화면 구도를 비교했어요.'
  if (isClosePortrait(query)) return '화면에 보이는 머리와 어깨 위치를 비교했어요.'
  const oriented = flipped ? flip(target) : target
  const queryShape = preparePose(query)
  const targetShape = preparePose(oriented)
  if (!queryShape || !targetShape) return '어깨와 팔꿈치가 화면에 잘 보이도록 서 보세요.'
  const upper = queryShape.full.upperBodyOnly || targetShape.full.upperBodyOnly
  const current = (upper ? queryShape.upper : queryShape.full).points
  const desired = (upper ? targetShape.upper : targetShape.full).points
  const adjustments = [[15, '왼팔'], [16, '오른팔'], [25, '왼쪽 무릎'], [26, '오른쪽 무릎']] as const
  const candidates = adjustments.filter(([i]) => (!(upper && i >= 25)) && isVisible(current[i]) && isVisible(desired[i]))
    .map(([i, name]) => ({ name, dy: current[i].y - desired[i].y, dx: current[i].x - desired[i].x }))
    .sort((a, b) => Math.hypot(b.dy, b.dx) - Math.hypot(a.dy, a.dx))
  const first = candidates[0]
  if (!first || Math.hypot(first.dx, first.dy) < 0.17) {
    return similarity(query, oriented, options).score >= 90 ? '기준 포즈와 거의 일치해요.' : '어깨와 몸통 각도를 기준 포즈에 맞춰 보세요.'
  }
  const direction = Math.abs(first.dy) >= Math.abs(first.dx)
    ? (first.dy > 0 ? '위로' : '아래로')
    : (first.dx > 0 ? '몸의 오른쪽으로' : '몸의 왼쪽으로')
  return first.name + '을 조금 더 ' + direction + ' 움직여 보세요.'
}
