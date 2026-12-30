import { positionMatch } from './positionMatch'
import { prepareCandidate, preparePose, scorePrepared } from './poseMath'
import type { MatchOptions, Pose, Ranking } from './types'

type Request =
  | { type: 'index'; entries: Array<Pose & { id: string }> }
  | { type: 'search'; token: number; pose: Pose; options: MatchOptions; exhaustive: boolean; preferred: string[] }

let targets: Array<Pick<Pose, 'subjects'> & { id: string }> = []
let index = new Map<string, ReturnType<typeof prepareCandidate>>()
let cursor = 0

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'index') {
    targets = data.entries.filter(entry => entry.subjects?.length)
    index = new Map(data.entries.filter(entry => entry.landmarks.length === 33).map(entry => [entry.id, prepareCandidate(entry)]))
    cursor = 0
    return
  }
  if (data.pose.tip) {
    const tip = data.pose.tip
    const top = targets.map(entry => positionMatch(entry, tip, data.options.subjectKind ?? 'all'))
      .filter((item): item is Ranking => Boolean(item))
      .sort((a, b) => b.score - a.score).slice(0, 5)
    self.postMessage({ token: data.token, top })
    return
  }
  const query = preparePose(data.pose)
  const top: Ranking[] = []
  if (query) {
    const entries = [...index.values()]
    if (!data.exhaustive && entries.length > 280) {
      const budget = 220
      const candidates = new Map(entries.slice(0, 40).map(entry => [entry.id, entry]))
      for (const id of data.preferred) {
        const item = index.get(id)
        if (item) candidates.set(id, item)
      }
      for (let count = 0; count < budget; count++) {
        const entry = entries[cursor++ % entries.length]
        candidates.set(entry.id, entry)
      }
      entries.splice(0, entries.length, ...candidates.values())
    }
    for (const entry of entries) {
      const result = scorePrepared(query, entry, data.options)
      if (result.score <= 0 || (top.length >= 5 && result.score <= top[4].score)) continue
      top.push(result)
      top.sort((a, b) => b.score - a.score)
      if (top.length > 5) top.pop()
    }
  }
  self.postMessage({ token: data.token, top })
}
