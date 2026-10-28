import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error .mjs lives in netlify/
import { createHandler } from '../../netlify/functions/weather.mjs'

const HH = 'b26c69c0-5a09-4a6b-b0aa-df640201524a'
const req = (qs = `?household_id=${HH}`, init: RequestInit = { headers: { Authorization: 'Bearer tok' } }) =>
  new Request(`https://x.test/.netlify/functions/weather${qs}`, init)

function setup(result: { data?: unknown; error?: unknown }, weather: unknown = { available: true, summary: 'sunny' }) {
  const eq = vi.fn(() => ({ maybeSingle: async () => ({ data: result.data ?? null, error: result.error ?? null }) }))
  const select = vi.fn(() => ({ eq }))
  const from = vi.fn(() => ({ select }))
  const createClient = vi.fn(() => ({ from }))
  const getWeather = vi.fn(async () => weather)
  return { handler: createHandler({ createClient, getWeather, env: {} }), eq, select, from, createClient, getWeather }
}

describe('weather function', () => {
  it('answers OPTIONS with 204 and CORS', async () => {
    const { handler } = setup({})
    const res = await handler(req('', { method: 'OPTIONS' }))
    expect(res.status).toBe(204)
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
  })

  it('401 without a bearer token', async () => {
    const { handler, createClient } = setup({})
    expect((await handler(req(`?household_id=${HH}`, {}))).status).toBe(401)
    expect(createClient).not.toHaveBeenCalled()
  })

  it('400 on a bad household id', async () => {
    const { handler } = setup({})
    expect((await handler(req('?household_id=nope'))).status).toBe(400)
    expect((await handler(req(''))).status).toBe(400)
  })

  it('404 when RLS returns no row (non-member) and filters by household id', async () => {
    const { handler, eq, select, createClient } = setup({ data: null })
    const res = await handler(req())
    expect(res.status).toBe(404)
    expect(await res.json()).toEqual({ ok: false, reason: 'not_found' })
    expect(eq).toHaveBeenCalledWith('id', HH)
    expect(String((select.mock.calls as unknown as string[][])[0][0])).not.toContain('passcode')
    const opts = (createClient.mock.calls as unknown as [string, string, { global: { headers: Record<string, string> } }][])[0][2]
    expect(opts.global.headers.Authorization).toBe('Bearer tok')
  })

  it('not_set_up when the location columns are missing', async () => {
    const { handler } = setup({ error: { code: '42703', message: 'column households.latitude does not exist' } })
    const res = await handler(req())
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ ok: true, available: false, reason: 'not_set_up' })
  })

  it('no_location when lat/lon are null', async () => {
    const { handler, getWeather } = setup({ data: { id: HH, latitude: null, longitude: null } })
    expect(await (await handler(req())).json()).toMatchObject({ available: false, reason: 'no_location' })
    expect(getWeather).not.toHaveBeenCalled()
  })

  it('returns the weather summary using that household location', async () => {
    const { handler, getWeather } = setup({ data: { id: HH, location_name: 'Town, TX', latitude: '32.5', longitude: -97.1, timezone: 'America/Chicago' } })
    const res = await handler(req())
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body).toMatchObject({ ok: true, householdId: HH, available: true, summary: 'sunny' })
    expect(getWeather).toHaveBeenCalledWith({ latitude: 32.5, longitude: -97.1, timezone: 'America/Chicago', locationName: 'Town, TX' })
    expect(res.headers.get('cache-control')).toContain('private')
  })

  it('never 500s: a thrown error becomes available:false', async () => {
    const { handler, getWeather } = setup({ data: { id: HH, latitude: 1, longitude: 2 } })
    getWeather.mockRejectedValueOnce(new Error('secret detail'))
    const res = await handler(req())
    expect(res.status).toBe(200)
    const text = await res.text()
    expect(text).toContain('"available":false')
    expect(text).not.toContain('secret detail')
  })
})
