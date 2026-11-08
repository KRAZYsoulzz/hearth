import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { refreshBotSession, type RefreshLock, type SecretStore, type TokenClient } from './botRefresh.ts'

const SIGNUP = 'rt-signup-do-not-log'
const ROTATED = 'rt-rotated-do-not-log'
const ACCESS = 'at-access-do-not-log'

function storeFrom(initial: string | null): SecretStore & { saved: string[]; writesBeforeWork: boolean[] } {
  let current = initial
  const saved: string[] = []
  const writesBeforeWork: boolean[] = []
  return {
    saved,
    writesBeforeWork,
    async readRefreshToken() {
      return current
    },
    async writeRefreshToken(token: string) {
      current = token
      saved.push(token)
    },
  }
}

function client(behavior: 'rotate' | 'reject', calls: string[]): TokenClient {
  return {
    async refresh(refreshToken: string) {
      calls.push(refreshToken)
      if (behavior === 'reject') return { ok: false, rejected: true }
      return { ok: true, accessToken: ACCESS, refreshToken: ROTATED }
    },
  }
}

describe('bot refresh session', () => {
  it('persists the rotated refresh token before household work and does not log tokens', async () => {
    const saved = storeFrom(SIGNUP)
    const calls: string[] = []
    const logs: string[] = []
    let workSawStored = ''
    const order: string[] = []
    const recording: SecretStore = {
      readRefreshToken: () => saved.readRefreshToken(),
      writeRefreshToken: async (token) => {
        order.push('persist')
        await saved.writeRefreshToken(token)
      },
    }
    const access = await refreshBotSession({
      store: recording,
      client: client('rotate', calls),
      lock: { inflight: null },
      log: (message) => logs.push(message),
      work: async (accessToken) => {
        order.push('work')
        workSawStored = (await saved.readRefreshToken()) ?? ''
        return accessToken
      },
    })
    expect(access).toBe(ACCESS)
    expect(calls).toEqual([SIGNUP])
    expect(saved.saved).toEqual([ROTATED])
    expect(order).toEqual(['persist', 'work'])
    expect(workSawStored).toBe(ROTATED)
    const blob = logs.join('\n')
    expect(blob).not.toContain(SIGNUP)
    expect(blob).not.toContain(ROTATED)
    expect(blob).not.toContain(ACCESS)
  })

  it('runs one refresh for overlapping callers', async () => {
    const saved = storeFrom(SIGNUP)
    const calls: string[] = []
    let release: () => void = () => {}
    const gate = new Promise<void>((resolve) => {
      release = resolve
    })
    const slow: TokenClient = {
      async refresh(refreshToken: string) {
        calls.push(refreshToken)
        await gate
        return { ok: true, accessToken: ACCESS, refreshToken: ROTATED }
      },
    }
    const lock: RefreshLock = { inflight: null }
    const first = refreshBotSession({
      store: saved,
      client: slow,
      lock,
      work: async (token) => `a:${token}`,
    })
    const second = refreshBotSession({
      store: saved,
      client: slow,
      lock,
      work: async (token) => `b:${token}`,
    })
    release()
    await expect(Promise.all([first, second])).resolves.toEqual([`a:${ACCESS}`, `b:${ACCESS}`])
    expect(calls).toEqual([SIGNUP])
    expect(saved.saved).toEqual([ROTATED])
  })

  it('does not reuse a consumed token when storing the rotated token fails', async () => {
    const calls: string[] = []
    const logs: string[] = []
    const lock: RefreshLock = { inflight: null, rejectedToken: null }
    let stored = SIGNUP
    const store: SecretStore = {
      async readRefreshToken() {
        return stored
      },
      async writeRefreshToken(token: string) {
        throw new Error(`disk full while writing ${token}`)
      },
    }
    const run = () => refreshBotSession({
      store,
      client: client('rotate', calls),
      lock,
      log: (message) => logs.push(message),
      work: async () => {
        throw new Error('work must not run')
      },
    })
    await expect(run()).rejects.toThrow('Refresh token was rotated but not stored. Not retrying.')
    await expect(run()).rejects.toThrow('Refresh token was rejected. Not retrying.')
    expect(calls).toEqual([SIGNUP])
    expect(stored).toBe(SIGNUP)
    const blob = `${logs.join('\n')}\n${String((await run().catch((error: unknown) => error)))}`
    expect(blob).not.toContain(SIGNUP)
    expect(blob).not.toContain(ROTATED)
    expect(blob).not.toContain(ACCESS)
  })

  it('does not retry a rejected refresh token or run household work', async () => {
    const saved = storeFrom(SIGNUP)
    const calls: string[] = []
    const logs: string[] = []
    const lock: RefreshLock = { inflight: null }
    const run = () => refreshBotSession({
      store: saved,
      client: client('reject', calls),
      lock,
      log: (message) => logs.push(message),
      work: async () => {
        throw new Error('work must not run')
      },
    })
    await expect(run()).rejects.toThrow('Refresh token was rejected. Not retrying.')
    await expect(run()).rejects.toThrow('Refresh token was rejected. Not retrying.')
    expect(calls).toEqual([SIGNUP])
    expect(saved.saved).toEqual([])
    const blob = logs.join('\n')
    expect(blob).not.toContain(SIGNUP)
    expect(blob).not.toContain(ROTATED)
    expect(blob).not.toContain(ACCESS)
  })
})

describe('bot refresh instructions', () => {
  it('documents one refresher, persist-before-work, no rejected retry, and no tokens in logs', () => {
    const doc = fs.readFileSync(path.resolve(import.meta.dirname, '../../GROK.md'), 'utf8')
    expect(doc).toContain('Only one refresh may run at a time.')
    expect(doc).toContain('Save the new refresh_token before any household read or write.')
    expect(doc).toContain('Do not retry a rejected refresh token.')
    expect(doc).toContain('Never write a refresh token or access token to logs.')
    expect(doc).toContain('Signup creates a new user. It does not renew an existing household member.')
    expect(doc).toContain('`scheduled_date`, `meal_date`, and `note_date` are America/Chicago calendar dates')
    expect(doc).toContain('If storing the new refresh token fails, do not send that consumed refresh token again.')
    expect(doc).toContain('One process may hold the refresh secret. The in-memory lock only orders overlapping calls in that process. It does not coordinate another process, another computer, or a restart.')
    expect(doc).toContain('The secret store must durably commit the new refresh token before household work. A crash after the server rotates the token and before that commit leaves the previous token dead, and this process cannot recover it.')
    expect(doc).not.toContain('Each run, refresh the token: `POST /auth/v1/token?grant_type=refresh_token`, body `{"refresh_token": "..."}`.')
  })
})
