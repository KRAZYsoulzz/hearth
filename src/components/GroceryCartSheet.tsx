import { useCallback, useEffect, useState } from 'react'
import {
  buildStoreSearchUrl,
  disconnectKroger,
  fetchKrogerStatus,
  formatGroceryListForCopy,
  getKrogerConnectUrl,
  OTHER_STORES,
  resolveKrogerOrigin,
  searchKrogerStores,
  syncKrogerCart,
  type KrogerStatus,
  type KrogerStore,
  type KrogerSyncResult,
  type OtherStoreId,
} from '../lib/groceryCart.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { Sheet } from './bits.tsx'
import { HearthGlassLayer, HearthGlassLens } from './HearthGlass.tsx'

type CartProvider = 'kroger' | 'other'
const PROVIDER_STORAGE_KEY = 'hearth_cart_provider_v1'
const STORE_STORAGE_KEY = 'hearth_other_store_v1'

function loadSavedProvider(): CartProvider {
  try {
    const saved = localStorage.getItem(PROVIDER_STORAGE_KEY)
    if (saved === 'other' || saved === 'kroger') return saved
  } catch {
    // ignore storage errors
  }
  return 'kroger'
}

function loadSavedOtherStore(): OtherStoreId {
  try {
    const saved = localStorage.getItem(STORE_STORAGE_KEY) as OtherStoreId | null
    if (saved && OTHER_STORES.some((s) => s.id === saved)) return saved
  } catch {
    // ignore storage errors
  }
  return 'walmart'
}

export function GroceryCartSheet({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const household = data?.household
  const openGroceries = (data?.groceries ?? []).filter((g) => !g.done)
  const openCount = openGroceries.length

  const [provider, setProvider] = useState<CartProvider>(loadSavedProvider)
  const [otherStore, setOtherStore] = useState<OtherStoreId>(loadSavedOtherStore)
  const [listCopied, setListCopied] = useState(false)

  // Kroger state
  const [krogerStatus, setKrogerStatus] = useState<KrogerStatus | null>(null)
  const [krogerLoading, setKrogerLoading] = useState(false)
  const [changingStore, setChangingStore] = useState(false)
  const [zip, setZip] = useState('')
  const [searchingStores, setSearchingStores] = useState(false)
  const [stores, setStores] = useState<KrogerStore[]>([])
  const [selectedStore, setSelectedStore] = useState<KrogerStore | null>(null)
  const [connectUrl, setConnectUrl] = useState<string | null>(null)
  const [connectBusy, setConnectBusy] = useState(false)
  const [krogerSyncing, setKrogerSyncing] = useState(false)
  const [krogerSyncResult, setKrogerSyncResult] = useState<KrogerSyncResult | null>(null)
  const [krogerError, setKrogerError] = useState<string | null>(null)
  const [disconnecting, setDisconnecting] = useState(false)

  const refreshKrogerStatus = useCallback(async () => {
    if (!household?.id || api.mode !== 'supabase') return
    setKrogerLoading(true)
    setKrogerError(null)
    try {
      const status = await fetchKrogerStatus(household.id)
      setKrogerStatus(status)
      if (!status.ok && status.error) {
        setKrogerError(status.error)
      } else if (status.connected) {
        setChangingStore(false)
        setConnectUrl(null)
      }
    } finally {
      setKrogerLoading(false)
    }
  }, [household?.id, api.mode])

  function handleClose() {
    setKrogerSyncResult(null)
    setListCopied(false)
    setKrogerError(null)
    onClose()
  }

  useEffect(() => {
    if (!open || api.mode !== 'supabase') return
    void refreshKrogerStatus()
  }, [open, api.mode, refreshKrogerStatus])

  // Auto-refresh Kroger status when returning from Kroger OAuth tab or popup
  useEffect(() => {
    if (!open || api.mode !== 'supabase') return
    const expectedOrigin = resolveKrogerOrigin()

    function onMessage(event: MessageEvent) {
      if (event.origin !== expectedOrigin) return
      const payload = event.data as { type?: string } | null
      if (payload?.type === 'HEARTH_KROGER_CONNECTED') {
        void refreshKrogerStatus()
      }
    }

    function onFocusOrVisible() {
      if (document.visibilityState === 'hidden') return
      if (connectUrl) {
        void refreshKrogerStatus()
      }
    }

    window.addEventListener('message', onMessage)
    window.addEventListener('focus', onFocusOrVisible)
    document.addEventListener('visibilitychange', onFocusOrVisible)
    return () => {
      window.removeEventListener('message', onMessage)
      window.removeEventListener('focus', onFocusOrVisible)
      document.removeEventListener('visibilitychange', onFocusOrVisible)
    }
  }, [open, api.mode, connectUrl, refreshKrogerStatus])

  function switchProvider(next: CartProvider) {
    setProvider(next)
    try {
      localStorage.setItem(PROVIDER_STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }

  function pickOtherStore(next: OtherStoreId) {
    setOtherStore(next)
    try {
      localStorage.setItem(STORE_STORAGE_KEY, next)
    } catch {
      // ignore
    }
  }

  async function handleSearchStores(e: React.FormEvent) {
    e.preventDefault()
    if (!household?.id) return
    const cleanZip = zip.replace(/\D/g, '').slice(0, 5)
    if (cleanZip.length !== 5) {
      setKrogerError('Enter a 5-digit ZIP code.')
      return
    }
    setSearchingStores(true)
    setKrogerError(null)
    setSelectedStore(null)
    setConnectUrl(null)
    try {
      const res = await searchKrogerStores(household.id, cleanZip)
      if (!res.ok) {
        setKrogerError(res.error || 'Could not find nearby stores.')
        setStores([])
      } else {
        setStores(res.locations ?? [])
        if ((res.locations ?? []).length === 0) {
          setKrogerError(`No Kroger-family stores found near ${cleanZip}. Try the Other Stores tab instead.`)
        }
      }
    } finally {
      setSearchingStores(false)
    }
  }

  async function handlePickStore(store: KrogerStore) {
    if (!household?.id) return
    setSelectedStore(store)
    setConnectBusy(true)
    setKrogerError(null)
    setConnectUrl(null)
    try {
      const res = await getKrogerConnectUrl(household.id, store.locationId, store.name)
      if (!res.ok || !res.url) {
        setKrogerError(res.error || 'Could not start Kroger sign-in.')
      } else {
        setConnectUrl(res.url)
      }
    } finally {
      setConnectBusy(false)
    }
  }

  async function handleKrogerSync() {
    if (!household?.id || openCount === 0) return
    setKrogerSyncing(true)
    setKrogerError(null)
    setKrogerSyncResult(null)
    try {
      const res = await syncKrogerCart(household.id)
      setKrogerSyncResult(res)
      if (!res.ok && res.error) {
        setKrogerError(res.error)
      } else {
        void refreshKrogerStatus()
      }
    } finally {
      setKrogerSyncing(false)
    }
  }

  async function handleDisconnectKroger() {
    if (!household?.id) return
    setDisconnecting(true)
    setKrogerError(null)
    try {
      const res = await disconnectKroger(household.id)
      if (!res.ok) {
        setKrogerError(res.error || 'Could not disconnect Kroger.')
      } else {
        setKrogerStatus({ ok: true, connected: false, configured: krogerStatus?.configured })
        setKrogerSyncResult(null)
        setChangingStore(false)
        setSelectedStore(null)
        setConnectUrl(null)
      }
    } finally {
      setDisconnecting(false)
    }
  }

  function handleCopyList() {
    if (!household || openCount === 0) return
    const text = formatGroceryListForCopy(
      openGroceries.map((g) => g.name),
      household.name,
    )
    void navigator.clipboard.writeText(text)
    setListCopied(true)
    setTimeout(() => setListCopied(false), 2200)
  }

  if (!data || !household) return null

  const isConnected = Boolean(krogerStatus?.connected) && !changingStore
  const activeStoreOption = OTHER_STORES.find((s) => s.id === otherStore) ?? OTHER_STORES[0]

  return (
    <Sheet open={open} title="Send Groceries to Cart" onClose={handleClose}>
      <div className="stack cart-sheet-stack">
        <div className="cart-summary-bar">
          <div>
            <strong>
              {openCount === 0
                ? 'No open grocery items'
                : `${openCount} ${openCount === 1 ? 'item' : 'items'} ready to shop`}
            </strong>
            <p className="meta" style={{ margin: '2px 0 0' }}>
              Sync straight to a Kroger-family Pickup cart, or quick-shop Walmart, Target, Instacart &amp; more.
            </p>
          </div>
        </div>

        <div className="seg seg-2" role="radiogroup" data-glass-host aria-label="Grocery cart provider">
          <HearthGlassLens value={provider} />
          <button
            type="button"
            role="radio"
            aria-checked={provider === 'kroger'}
            aria-pressed={provider === 'kroger'}
            onClick={() => switchProvider('kroger')}
          >
            {provider === 'kroger' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
            <span className="glass-lens-label">Kroger Pickup</span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={provider === 'other'}
            aria-pressed={provider === 'other'}
            onClick={() => switchProvider('other')}
          >
            {provider === 'other' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
            <span className="glass-lens-label">Other Stores</span>
          </button>
        </div>

        {provider === 'kroger' && (
          <div className="stack cart-provider-panel">
            <p className="meta" style={{ margin: 0 }}>
              Direct cart sync for Kroger, King Soopers, Fred Meyer, Ralphs, Harris Teeter, Fry&apos;s, Smith&apos;s, QFC &amp; Mariano&apos;s.
            </p>

            {api.mode === 'local' ? (
              <div className="cart-notice">
                <strong>Synced household required</strong>
                <p className="meta" style={{ margin: '3px 0 0' }}>
                  Kroger Pickup connects to your family&apos;s synced Hearth account. Switch to Other Stores or sign in to a synced household.
                </p>
              </div>
            ) : krogerLoading && !krogerStatus ? (
              <p className="meta">Checking Kroger connection…</p>
            ) : isConnected ? (
              <div className="stack" style={{ gap: '10px' }}>
                <div className="settings-status-box is-good">
                  <div>
                    <strong>Connected to {krogerStatus?.locationName || 'Kroger'}</strong>
                    <p className="meta" style={{ margin: '2px 0 0' }}>
                      {krogerStatus?.syncedCount
                        ? `${krogerStatus.syncedCount} items already synced to your cart`
                        : 'Ready for one-tap Pickup cart sync'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="text-btn"
                      onClick={() => {
                        setChangingStore(true)
                        setStores([])
                        setSelectedStore(null)
                        setConnectUrl(null)
                      }}
                    >
                      Change store
                    </button>
                    <button
                      type="button"
                      className="text-btn danger"
                      disabled={disconnecting}
                      onClick={() => void handleDisconnectKroger()}
                    >
                      {disconnecting ? 'Removing…' : 'Disconnect'}
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  data-glass-host
                  className="btn btn-sm btn-accent cart-cta-btn"
                  disabled={krogerSyncing || openCount === 0}
                  onClick={() => void handleKrogerSync()}
                >
                  <HearthGlassLayer variant="cta" optics={{ tintColor: '#e07a4c' }} />
                  <span>
                    {krogerSyncing
                      ? 'Matching & adding to Kroger…'
                      : openCount === 0
                        ? 'Add groceries to sync'
                        : `Send ${openCount} ${openCount === 1 ? 'item' : 'items'} to Kroger Cart`}
                  </span>
                </button>

                {krogerSyncResult?.ok && (
                  <div className="cart-result-card">
                    <strong>
                      {krogerSyncResult.synced && krogerSyncResult.synced > 0
                        ? `Added ${krogerSyncResult.synced} ${krogerSyncResult.synced === 1 ? 'item' : 'items'} to ${krogerSyncResult.location || 'Kroger'}`
                        : krogerSyncResult.message || 'Your Kroger cart is already up to date.'}
                    </strong>
                    {typeof krogerSyncResult.est_total === 'number' && krogerSyncResult.est_total > 0 && (
                      <p className="meta" style={{ margin: '4px 0 0' }}>
                        Est. synced cart total: ~${krogerSyncResult.est_total.toFixed(2)}
                      </p>
                    )}
                    {krogerSyncResult.unmatched && krogerSyncResult.unmatched.length > 0 && (
                      <div className="cart-unmatched-list">
                        <span className="kicker">Needs a quick look</span>
                        <ul>
                          {krogerSyncResult.unmatched.map((u) => (
                            <li key={u.requested_name}>
                              <strong>{u.requested_name}</strong> — {u.reason}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="stack" style={{ gap: '10px' }}>
                <form className="cart-zip-row" onSubmit={(e) => void handleSearchStores(e)}>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={5}
                    value={zip}
                    onChange={(e) => setZip(e.target.value.replace(/\D/g, '').slice(0, 5))}
                    placeholder="5-digit ZIP code"
                    aria-label="ZIP code for nearby Kroger stores"
                  />
                  <button
                    type="submit"
                    data-glass-host
                    className="btn btn-sm secondary cart-zip-btn"
                    disabled={searchingStores || zip.length < 5}
                  >
                    <HearthGlassLayer variant="pill" />
                    <span>{searchingStores ? 'Searching…' : 'Find stores'}</span>
                  </button>
                </form>

                {stores.length > 0 && (
                  <div className="cart-store-list" role="radiogroup" aria-label="Nearby Kroger stores">
                    {stores.map((store) => {
                      const picked = selectedStore?.locationId === store.locationId
                      return (
                        <button
                          key={store.locationId}
                          type="button"
                          className={`cart-store-card${picked ? ' is-selected' : ''}`}
                          onClick={() => void handlePickStore(store)}
                        >
                          <span className="cart-store-head">
                            <strong>{store.name}</strong>
                            {store.chain && <span className="cart-store-chain">{store.chain}</span>}
                          </span>
                          {store.address && <span className="meta">{store.address}</span>}
                        </button>
                      )
                    })}
                  </div>
                )}

                {connectBusy && <p className="meta">Preparing Kroger sign-in link…</p>}

                {connectUrl && selectedStore && (
                  <div className="cart-connect-box">
                    <p className="meta" style={{ margin: 0 }}>
                      Store selected: <strong>{selectedStore.name}</strong>. Sign in on Kroger to authorize Pickup cart access.
                    </p>
                    <div className="cart-connect-actions">
                      <a
                        href={connectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        data-glass-host
                        className="btn btn-sm btn-accent cart-cta-btn"
                      >
                        <HearthGlassLayer variant="cta" optics={{ tintColor: '#e07a4c' }} />
                        <span>Sign in with Kroger</span>
                      </a>
                      <button
                        type="button"
                        data-glass-host
                        className="btn btn-sm secondary cart-secondary-btn"
                        disabled={krogerLoading}
                        onClick={() => void refreshKrogerStatus()}
                      >
                        <HearthGlassLayer variant="pill" />
                        <span>{krogerLoading ? 'Checking…' : 'I finished signing in'}</span>
                      </button>
                    </div>
                  </div>
                )}

                {changingStore && (
                  <button
                    type="button"
                    className="text-btn"
                    style={{ alignSelf: 'flex-start' }}
                    onClick={() => setChangingStore(false)}
                  >
                    Keep current store
                  </button>
                )}
              </div>
            )}

            {krogerError && <p className="error" style={{ margin: 0, fontSize: '0.84rem' }}>{krogerError}</p>}
          </div>
        )}

        {provider === 'other' && (
          <div className="stack cart-provider-panel">
            <p className="meta" style={{ margin: 0 }}>
              Shop any store right now — copy your full list or tap each item to open it directly in {activeStoreOption.name}.
            </p>

            <div className="chips" role="radiogroup" aria-label="Choose grocery store">
              {OTHER_STORES.map((store) => (
                <button
                  key={store.id}
                  type="button"
                  role="radio"
                  className="chip"
                  aria-checked={otherStore === store.id}
                  aria-pressed={otherStore === store.id}
                  onClick={() => pickOtherStore(store.id)}
                >
                  {store.name}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-glass-host
              className="btn btn-sm btn-accent cart-cta-btn"
              disabled={openCount === 0}
              onClick={handleCopyList}
            >
              <HearthGlassLayer variant="cta" optics={{ tintColor: '#e07a4c' }} />
              <span>
                {listCopied
                  ? `Copied ${openCount} ${openCount === 1 ? 'item' : 'items'}!`
                  : openCount === 0
                    ? 'Add groceries first'
                    : `Copy full list (${openCount} ${openCount === 1 ? 'item' : 'items'})`}
              </span>
            </button>

            {openCount > 0 && (
              <div className="cart-quickshop-list" aria-label={`Quick shop items on ${activeStoreOption.name}`}>
                {openGroceries.map((item) => (
                  <div key={item.id} className="cart-quickshop-row">
                    <label className="cart-quickshop-check">
                      <input
                        type="checkbox"
                        checked={item.done}
                        onChange={() => api.toggleGrocery(item.id)}
                      />
                      <span>{item.name}</span>
                    </label>
                    <a
                      href={buildStoreSearchUrl(otherStore, item.name)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="cart-quickshop-link"
                    >
                      {activeStoreOption.name}
                    </a>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Sheet>
  )
}
