// Deploy separately as a Cloudflare Worker. Configure secrets in the Worker dashboard.
const origin = 'https://michgajgo.github.io'
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Access-Control-Allow-Methods': 'OPTIONS, POST',
  'Cache-Control': 'no-store',
  'Vary': 'Origin',
}

function fail(status) {
  return new Response(null, { status, headers })
}

export default {
  async fetch(request, env) {
    if (request.headers.get('Origin') !== origin) return fail(403)
    if (request.method === 'OPTIONS') return fail(204)
    if (request.method !== 'POST') return fail(405)
    if (!env.GOOGLE_API_KEY || !env.GOOGLE_CX || !env.ACCESS_TOKEN || env.ACCESS_TOKEN.length < 32) return fail(503)
    if (request.headers.get('Authorization') !== 'Bearer ' + env.ACCESS_TOKEN) return fail(401)
    if (Number(request.headers.get('Content-Length')) > 1024) return fail(413)
    const body = await request.json().catch(() => null)
    if (typeof body?.query !== 'string' || body.query.length > 180 || !body.query.trim()) return fail(400)
    const url = new URL('https://customsearch.googleapis.com/customsearch/v1')
    url.search = new URLSearchParams({
      cx: env.GOOGLE_CX, q: body.query, searchType: 'image', safe: 'active',
      imgType: 'photo', num: '10', rights: 'cc_publicdomain|cc_attribute',
    }).toString()
    try {
      const result = await fetch(url, {
        headers: { 'X-Goog-Api-Key': env.GOOGLE_API_KEY },
        redirect: 'error',
      })
      if (!result.ok) return fail(result.status === 429 ? 429 : 502)
      const data = await result.json()
      const images = (data.items ?? []).filter(item => item.link?.startsWith('https://')).map(item => ({
        id: item.link, name: item.title, url: item.link, page: item.image?.contextLink,
      }))
      return Response.json({ images }, { headers })
    } catch {
      return fail(502)
    }
  },
}
