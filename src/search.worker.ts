import { gestures, handSimilarity } from './gesture'
import { prepareCandidate, preparePose, scorePrepared } from './poseMath'
import type { MatchOptions, Pose, Ranking } from './types'

type Request =
  | { type: 'index'; entries: Array<Pose & { id: string }> }
  | { type: 'search'; token: number; pose: Pose; options: MatchOptions; exhaustive: boolean; preferred: string[] }

let index = new Map<string, ReturnType<typeof prepareCandidate>>()
let cursor = 0

self.onmessage = ({ data }: MessageEvent<Request>) => {
  if (data.type === 'index') {
    index = new Map(data.entries.map(entry => [entry.id, prepareCandidate(entry)]))
    cursor = 0
    return
  }
  const query = preparePose(data.pose)
  const top: Ranking[] = []
  const hands = gestures(data.pose)
  if (query || (data.options.handPriority && hands.length)) {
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
      let result: Ranking
      if (query) {
        result = scorePrepared(query, entry, data.options)
      } else {
        const normal = handSimilarity(hands, entry.normal?.hands ?? [])
        const mirrored = handSimilarity(hands, entry.mirrored?.hands ?? [])
        result = { id: entry.id, score: 100 * Math.max(normal, mirrored), flipped: mirrored > normal }
      }
      if (result.score <= 0 || (top.length >= 5 && result.score <= top[4].score)) continue
      top.push(result)
      top.sort((a, b) => b.score - a.score)
      if (top.length > 5) top.pop()
    }
  }
  self.postMessage({ token: data.token, top })
}
