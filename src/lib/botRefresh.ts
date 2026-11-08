/**
 * Tested contract for a bot host that already holds one refresh token.
 * The phone app does not call this. The lock only orders overlapping calls
 * inside one process; it does not cover another process, another computer, or a restart.
 */
export type SecretStore = {
  readRefreshToken(): Promise<string | null>
  writeRefreshToken(token: string): Promise<void>
}

export type TokenClient = {
  refresh(refreshToken: string): Promise<
    | { ok: true; accessToken: string; refreshToken: string }
    | { ok: false; rejected: true }
  >
}

export type RefreshLock = {
  inflight: Promise<string> | null
  rejectedToken?: string | null
}

const processLock: RefreshLock = { inflight: null, rejectedToken: null }

const REJECTED = 'Refresh token was rejected. Not retrying.'
const NOT_STORED = 'Refresh token was rotated but not stored. Not retrying.'

async function performRefresh(
  store: SecretStore,
  client: TokenClient,
  log: (message: string) => void,
  lock: RefreshLock,
): Promise<string> {
  const current = await store.readRefreshToken()
  if (!current) {
    log('bot refresh skipped: no refresh token stored')
    throw new Error('No refresh token stored.')
  }
  if (lock.rejectedToken && current === lock.rejectedToken) {
    log('bot refresh rejected; not retrying')
    throw new Error(REJECTED)
  }
  const response = await client.refresh(current)
  if (!response.ok) {
    lock.rejectedToken = current
    log('bot refresh rejected; not retrying')
    throw new Error(REJECTED)
  }
  // The server has consumed `current`. A later caller must not send it, even when the store write fails.
  lock.rejectedToken = current
  try {
    await store.writeRefreshToken(response.refreshToken)
  } catch {
    log('bot refresh storage failed; not retrying the previous token')
    throw new Error(NOT_STORED)
  }
  log('bot refresh stored')
  return response.accessToken
}

/** One refresh at a time. The rotated refresh token is stored before work runs. */
export async function refreshBotSession<T>(args: {
  store: SecretStore
  client: TokenClient
  work: (accessToken: string) => Promise<T>
  log?: (message: string) => void
  lock?: RefreshLock
}): Promise<T> {
  const lock = args.lock ?? processLock
  const log = args.log ?? (() => {})
  if (!lock.inflight) {
    let run: Promise<string>
    run = performRefresh(args.store, args.client, log, lock).finally(() => {
      if (lock.inflight === run) lock.inflight = null
    })
    lock.inflight = run
  }
  const accessToken = await lock.inflight
  return args.work(accessToken)
}
