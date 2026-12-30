import { getHead, matchHead } from './headPose'
import { positionMatch } from './positionMatch'
import { prepareCandidate, preparePose, scorePrepared } from './poseMath'
import type { MatchOptions, Pose, Ranking } from './types'

type Request =
  | { type: 'index'; entries: Array<Pose & { id: string }> }
  | { type: 'search'; token: number; pose: Pose; options: MatchOptions }

let portraits: Array<{ id: string; head: NonNullable<Pose['head']> }> = []
let targets: Array<Pick<Pose, 'subjects'> & { id: string }> = []
let index = new Map<string, ReturnType<typeof prepareCandidate>>()

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'index') {
    portraits = data.entries.flatMap(entry => {
      const head = getHead(entry)
      return head ? [{ id: entry.id, head }] : []
    })
    targets = data.entries.filter(entry => entry.subjects?.length)
    index = new Map(data.entries.filter(entry => entry.landmarks.length === 33).map(entry => [entry.id, prepareCandidate(entry)]))
    return
  }
  if (data.pose.head) {
    const query = data.pose.head
    const top = portraits.map(({id, head}) => ({id, ...matchHead(query, head, data.options.face)}))
      .sort((a,b) => b.score - a.score).slice(0, 5)
    self.postMessage({ token: data.token, top })
    return
  }
  if (data.pose.tip) {
    const tip = data.pose.tip
    const top = targets.map(entry => positionMatch(entry, tip))
      .filter((item): item is Ranking => Boolean(item))
      .sort((a, b) => b.score - a.score).slice(0, 5)
    self.postMessage({ token: data.token, top })
    return
  }
  const query = preparePose(data.pose)
  const top: Ranking[] = []
  if (query) {
    for (const entry of index.values()) {
      const result = scorePrepared(query, entry, data.options)
      if (result.score <= 0 || (top.length >= 5 && result.score <= top[4].score)) continue
      top.push(result)
      top.sort((a, b) => b.score - a.score)
      if (top.length > 5) top.pop()
    }
  }
  self.postMessage({ token: data.token, top })
}
