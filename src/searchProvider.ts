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

export type ProviderKind = 'commons' | 'google' | 'off' | 'pexels' | 'unsplash' | 'proxy'

async function request<T>(url: URL, signal: AbortSignal, headers?: HeadersInit): Promise<T> {
  const response = await fetch(url, { signal, headers, mode: 'cors', referrerPolicy: 'no-referrer', credentials: 'omit' })
  if (!response.ok) throw new Error('외부 검색 서버가 HTTP ' + response.status + ' 응답을 보냈어요.')
  return response.json() as Promise<T>
}

function httpsUrl(value: string) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('HTTPS 주소를 입력해 주세요.')
  return url
}

export function makeProvider(kind: ProviderKind, secret: string, proxyToken = ''): ImageSearchProvider | null {
  if (kind === 'commons') return commonsProvider()
  const key = secret.trim()
  if (kind === 'off' || !key) return null
  if (kind === 'google') {
    const endpoint = httpsUrl(key)
    if (endpoint.search || endpoint.hash || endpoint.hostname.endsWith('googleapis.com')) {
      throw new Error('개인 프록시의 HTTPS 주소를 입력해 주세요.')
    }
    if (!proxyToken.trim() || proxyToken.startsWith('AIza')) throw new Error('개인 서버 접속 토큰을 입력해 주세요.')
    return {
      async search(query, signal) {
        const response = await fetch(endpoint, {
          method: 'POST', signal, credentials: 'omit', redirect: 'error',
          referrerPolicy: 'no-referrer', cache: 'no-store',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + proxyToken.trim() },
          body: JSON.stringify({ query }),
        })
        if (!response.ok) throw new Error('개인 서버가 HTTP ' + response.status + ' 응답을 보냈어요.')
        const data = await response.json() as { images: ImageCandidate[] }
        return data.images.slice(0, 10).map(item => ({
          id: 'google-' + item.id, url: httpsUrl(item.url).href, name: item.name,
          page: item.page, credit: 'Google 이미지 · 출처',
        }))
      },
    }
  }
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
          return [{ id: 'proxy-' + item.id, url: httpsUrl(item.url).href, name: typeof item.name === 'string' ? item.name : '외부 사진',
            credit: typeof item.credit === 'string' ? item.credit : undefined, page: typeof item.page === 'string' ? item.page : undefined }]
        } catch {
          return []
        }
      })
    },
  }
}

export async function fetchCandidate(candidate: ImageCandidate, signal: AbortSignal) {
  const response = await fetch(httpsUrl(candidate.url), { mode: 'cors', referrerPolicy: 'no-referrer', credentials: 'omit', signal })
  if (!response.ok) throw new Error('외부 이미지를 읽을 수 없어요.')
  if (Number(response.headers.get('Content-Length')) > 8_000_000) throw new Error('이미지 용량이 너무 커요.')
  const image = await response.blob()
  if (image.size > 8_000_000 || !/^image\/(jpeg|png|webp|avif)$/i.test(image.type)) throw new Error('지원되지 않는 이미지예요.')
  return image
}

const commonsCategories: Record<string, string> = {
  'street photography': 'Street photography',
  'person gesturing': 'People pointing',
  'person pointing up': 'People pointing up',
  'person pointing down': 'People pointing down',
  'person pointing left': 'People pointing left',
  'person pointing right': 'People pointing right',
  'person waving hand': 'People with arms raised',
  'person victory sign': 'People with arms raised',
  'arms raised victory': 'People with arms raised',
  'person raising hand': 'People with arms raised',
  'arms outstretched': 'People with arms spread',
  'fitness lunge': 'Lunges',
  'running athlete': 'Marathon runners',
  'standing athlete': 'People standing',
  'portrait arms crossed': 'Hands on hips',
}

interface CommonsPage {
  pageid: number
  title: string
  imageinfo?: Array<{
    thumburl: string
    descriptionurl: string
    mime: string
    extmetadata: Record<string, { value: string }>
  }>
}

export function commonsProvider(): ImageSearchProvider {
  const cursors = new Map<string, string>()
  const objectCategories = ['Bicycles', 'Coffee cups', 'Clocks', 'Chairs', 'Sailboats', 'Apples']
  let categoryIndex = 0
  return {
    async search(query, signal) {
      const category = query === 'everyday objects'
        ? objectCategories[categoryIndex++ % objectCategories.length]
        : commonsCategories[query] ?? 'People pointing'
      const url = new URL('https://commons.wikimedia.org/w/api.php')
      url.search = new URLSearchParams({
        action: 'query', generator: 'categorymembers', gcmtype: 'file',
        gcmtitle: 'Category:' + category, gcmlimit: '24',
        prop: 'imageinfo', iiprop: 'url|mime|extmetadata',
        iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|Categories',
        iiurlwidth: '500', origin: '*', format: 'json',
      }).toString()
      const next = cursors.get(category)
      if (next) url.searchParams.set('gcmcontinue', next)
      const response = await request<{
        query?: { pages: Record<string, CommonsPage> }
        continue?: { gcmcontinue: string }
        error?: unknown
      }>(url, signal)
      if (response.error) throw new Error('Wikimedia Commons 검색에 실패했어요.')
      cursors.set(category, response.continue?.gcmcontinue ?? '')
      return Object.values(response.query?.pages ?? {}).flatMap(page => {
        const info = page.imageinfo?.[0]
        if (!info || info.mime !== 'image/jpeg' || !info.thumburl) return []
        const description = page.title + ' ' + (info.extmetadata.Categories?.value ?? '')
        if (/nude|naked|nudity|lingerie|bikini|erotic|sexual|nackt|porn|fetish|nudist|topless|naturism|AI.generated/i.test(description)) return []
        const tags = info.extmetadata
        const license = tags.LicenseShortName?.value ?? ''
        if (!/^(CC BY(-SA)? [234]\.0|CC0|Public domain)$/.test(license)) return []
        const author = tags.Artist?.value.replace(/<[^>]*>/g, '').trim()
        if (!author || author.length > 180) return []
        return [{
          id: 'wm-' + page.pageid, name: page.title.slice(5), url: info.thumburl,
          credit: author + ' · ' + license, page: info.descriptionurl, license: tags.LicenseUrl?.value,
        }]
      })
    },
  }
}
