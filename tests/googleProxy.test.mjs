import { afterEach, expect, it, vi } from 'vitest'
import worker from '../proxy/google-worker.mjs'
import { makeProvider } from '../src/searchProvider'

const origin = 'https://michgajgo.github.io'
const host = 'https://my-proxy.example/'
const env = { GOOGLE_API_KEY: 'server-secret', GOOGLE_CX: 'custom-engine', ACCESS_TOKEN: 'random-token-only-for-these-tests' }

afterEach(() => vi.unstubAllGlobals())

it('rejects a missing proxy token and foreign origins before contacting Google', async () => {
  const upstream = vi.fn()
  vi.stubGlobal('fetch', upstream)
  const request = new Request(host, {method: 'POST', headers: { Origin: origin }})
  expect((await worker.fetch(request, env)).status).toBe(401)
  expect((await worker.fetch(new Request(host), env)).status).toBe(403)
  expect(upstream).not.toHaveBeenCalled()
})

it('only uses Google credentials on the server and returns image metadata', async () => {
  const provider = makeProvider('google', host, env.ACCESS_TOKEN)
  const mock = vi.fn(async (url, init) => {
    if (url.origin === new URL(host).origin) {
      expect(JSON.stringify(init)).not.toContain(env.GOOGLE_API_KEY)
      expect(JSON.parse(init.body)).toEqual({query:'everyday objects'})
      const req = new Request(url, {...init, headers: {...init.headers, Origin:origin}})
      return worker.fetch(req, env)
    }
    expect(url.hostname).toBe('customsearch.googleapis.com')
    expect(url.searchParams.get('safe')).toBe('active')
    expect(url.href).not.toContain(env.GOOGLE_API_KEY)
    expect(init.headers['X-Goog-Api-Key']).toBe(env.GOOGLE_API_KEY)
    return Response.json({items:[{title:'cup',link:'https://photo.example/cup.jpg',image:{contextLink:'https://photo.example/'}}]})
  })
  vi.stubGlobal('fetch',mock)
  const images = await provider.search('everyday objects', new AbortController().signal)
  expect(images[0].name).toBe('cup')
  expect(JSON.stringify(images)).not.toContain(env.GOOGLE_API_KEY)
  expect(mock).toHaveBeenCalledTimes(2)
})
