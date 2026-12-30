export interface ImageCandidate {
  id: string
  url: string
  name: string
  credit?: string
  page?: string
}

export interface ImageSearchProvider {
  search(query: string, signal: AbortSignal): Promise<ImageCandidate[]>
  recordDownload?(id: string, signal: AbortSignal): Promise<void>
}

export type ProviderKind = 'off' | 'pexels' | 'unsplash' | 'proxy'

async function request<T>(url: URL, signal: AbortSignal, headers?: HeadersInit): Promise<T> {
  const response = await fetch(url, { signal, headers, mode: 'cors', credentials: 'omit' })
  if (!response.ok) throw new Error('외부 검색 서버가 HTTP ' + response.status + ' 응답을 보냈어요.')
  return response.json() as Promise<T>
}

function httpsUrl(value: string) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('HTTPS 주소를 입력해 주세요.')
  return url
}

export function makeProvider(kind: ProviderKind, secret: string): ImageSearchProvider | null {
  const key = secret.trim()
  if (kind === 'off' || !key) return null
  if (kind === 'pexels') return {
    async search(query, signal) {
      const url = new URL('https://api.pexels.com/v1/search')
      url.search = new URLSearchParams({ query, per_page: '12' }).toString()
      const data = await request<{ photos: Array<{ id: number; alt?: string; src: { medium: string }; photographer: string; url: string }> }>(
        url, signal, { Authorization: key },
      )
      return data.photos.map(item => ({ id: 'pexels-' + item.id, url: item.src.medium, name: item.alt || 'Pexels 사진', credit: item.photographer + ' · Pexels', page: item.url }))
    },
  }
  if (kind === 'unsplash') return {
    async search(query, signal) {
      const url = new URL('https://api.unsplash.com/search/photos')
      url.search = new URLSearchParams({ query, per_page: '12' }).toString()
      const data = await request<{ results: Array<{ id: string; alt_description?: string; urls: { small: string }; user: { name: string; links: { html: string } }; links: { html: string } }> }>(
        url, signal, { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' },
      )
      return data.results.map(item => {
        const attribution = httpsUrl(item.user.links?.html || item.links.html)
        attribution.searchParams.set('utm_source', 'pose_twin')
        attribution.searchParams.set('utm_medium', 'referral')
        return { id: 'unsplash-' + item.id, url: item.urls.small, name: item.alt_description || 'Unsplash 사진', credit: item.user.name + ' · Unsplash', page: attribution.href }
      })
    },
    async recordDownload(id, signal) {
      if (!id.startsWith('unsplash-')) return
      const url = new URL('https://api.unsplash.com/photos/' + encodeURIComponent(id.slice('unsplash-'.length)) + '/download')
      await request(url, signal, { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' })
    },
  }
  const endpoint = httpsUrl(key)
  return {
    async search(query, signal) {
      const url = new URL(endpoint)
      url.searchParams.set('q', query)
      url.searchParams.set('limit', '12')
      const data = await request<{ images: ImageCandidate[] }>(url, signal)
      if (!Array.isArray(data.images)) throw new Error('프록시 응답에 images 배열이 필요해요.')
      return data.images.slice(0, 12).flatMap(item => {
        try {
          if (typeof item.id !== 'string' || typeof item.url !== 'string') return []
          return [{ ...item, id: 'proxy-' + item.id, url: httpsUrl(item.url).href, name: typeof item.name === 'string' ? item.name : '외부 사진' }]
        } catch {
          return []
        }
      })
    },
  }
}

export async function fetchCandidate(candidate: ImageCandidate, signal: AbortSignal) {
  const response = await fetch(httpsUrl(candidate.url), { mode: 'cors', credentials: 'omit', signal })
  if (!response.ok) throw new Error('외부 이미지를 읽을 수 없어요.')
  return response.blob()
}
