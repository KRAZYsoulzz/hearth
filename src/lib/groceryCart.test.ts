import { describe, expect, it, vi } from 'vitest'
// @ts-expect-error .mjs lives in netlify/
import { createInstacartHandler, normalizeGroceryLineItems } from '../../netlify/lib/instacart.mjs'

describe('normalizeGroceryLineItems', () => {
  it('trims, deduplicates case-insensitively, and caps at 100 items', () => {
    const raw = ['  Whole Milk  ', 'whole milk', '', { name: 'Eggs' }, 'Eggs', 'Sourdough Bread']
    const result = normalizeGroceryLineItems(raw)
    expect(result).toEqual([
      { name: 'Whole Milk', display_text: 'Whole Milk' },
      { name: 'Eggs', display_text: 'Eggs' },
      { name: 'Sourdough Bread', display_text: 'Sourdough Bread' },
    ])

    const huge = Array.from({ length: 130 }, (_, i) => `Item ${i + 1}`)
    expect(normalizeGroceryLineItems(huge)).toHaveLength(100)
  })
})

describe('createInstacartHandler', () => {
  it('returns 503 with missing_api_key when INSTACART_API_KEY is not configured', async () => {
    const handler = createInstacartHandler({ env: {} })
    const req = new Request('https://hilltophearth.netlify.app/.netlify/functions/instacart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ['Milk'] }),
    })
    const res = await handler(req)
    expect(res.status).toBe(503)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(body.code).toBe('missing_api_key')
  })

  it('rejects unauthenticated requests with 401 in production/Netlify', async () => {
    const handler = createInstacartHandler({
      env: { INSTACART_API_KEY: 'test-key', NETLIFY: 'true' },
    })
    const req = new Request('https://hilltophearth.netlify.app/.netlify/functions/instacart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ['Milk', 'Bread'] }),
    })
    const res = await handler(req)
    expect(res.status).toBe(401)
  })

  it('calls Instacart IDP products_link with Bearer auth and returns the cart URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ products_link_url: 'https://www.instacart.com/store/shopping_list/abc123' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const createClientMock = vi.fn().mockReturnValue({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: { id: 'f81ab9b2-0de0-4451-afc1-ce767859de41', name: 'Hilltop Hearth' }, error: null }),
          }),
        }),
      }),
    })

    const handler = createInstacartHandler({
      createClient: createClientMock as never,
      fetchImpl: fetchMock as never,
      env: {
        INSTACART_API_KEY: 'ic_secret_123',
        INSTACART_API_BASE: 'https://connect.dev.instacart.tools',
        NETLIFY: 'true',
      },
    })

    const req = new Request('https://hilltophearth.netlify.app/.netlify/functions/instacart', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer user-jwt-token',
      },
      body: JSON.stringify({
        householdId: 'f81ab9b2-0de0-4451-afc1-ce767859de41',
        items: ['Milk', 'Eggs', 'milk'],
      }),
    })

    const res = await handler(req)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body).toEqual({
      ok: true,
      url: 'https://www.instacart.com/store/shopping_list/abc123',
      itemCount: 2,
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(calledUrl).toBe('https://connect.dev.instacart.tools/idp/v1/products/products_link')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ic_secret_123')
    const sent = JSON.parse(String(init.body))
    expect(sent.title).toBe('Hilltop Hearth Grocery List')
    expect(sent.line_items).toHaveLength(2)
  })

  it('sanitizes upstream Instacart errors without leaking API keys', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'internal upstream detail ic_secret_123' }), { status: 500 }),
    )
    const handler = createInstacartHandler({
      fetchImpl: fetchMock as never,
      env: { INSTACART_API_KEY: 'ic_secret_123', NODE_ENV: 'development' },
    })
    const req = new Request('http://localhost:3000/.netlify/functions/instacart', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ['Apples'], householdName: 'Test Hearth' }),
    })
    const res = await handler(req)
    expect(res.status).toBe(502)
    const body = await res.json()
    expect(body.ok).toBe(false)
    expect(JSON.stringify(body)).not.toContain('ic_secret_123')
  })
})

describe('zero-key Other Stores helpers', () => {
  it('builds encoded store search links and clean copyable lists', async () => {
    const { buildStoreSearchUrl, formatGroceryListForCopy } = await import('./groceryCart.ts')
    expect(buildStoreSearchUrl('walmart', '2% milk')).toBe('https://www.walmart.com/search?q=2%25%20milk')
    expect(buildStoreSearchUrl('target', 'sourdough bread')).toBe('https://www.target.com/s?searchTerm=sourdough%20bread')
    expect(buildStoreSearchUrl('instacart', 'eggs')).toBe('https://www.instacart.com/store/s?k=eggs')
    expect(formatGroceryListForCopy(['Milk', 'Eggs'], 'Hilltop Hearth')).toBe(
      'Hilltop Hearth Grocery List (2):\n- Milk\n- Eggs',
    )
  })
})

