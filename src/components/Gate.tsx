import { useState, type FormEvent } from 'react'
import { useHousehold } from '../state/HouseholdContext.tsx'

function HearthEmblem({ pulse = false }: { pulse?: boolean }) {
  return (
    <div className={`gate-hero${pulse ? ' is-pulsing' : ''}`} aria-hidden="true">
      <div className="gate-emblem">
        <svg width="46" height="46" viewBox="0 0 64 64" fill="none">
          <path
            d="M10 30L32 11L54 30V51C54 52.6569 52.6569 54 51 54H13C11.3431 54 10 52.6569 10 51V30Z"
            fill="#e07a4c"
          />
          <path
            d="M25 54V38C25 34.134 28.134 31 32 31C35.866 31 39 34.134 39 38V54H25Z"
            fill="#fff6ec"
          />
          <path
            d="M32 36.5C32 36.5 36.2 40.3 36.2 44C36.2 46.32 34.32 48.2 32 48.2C29.68 48.2 27.8 46.32 27.8 44C27.8 40.3 32 36.5 32 36.5Z"
            fill="#ffba52"
          />
          <circle cx="32" cy="44.8" r="2.2" fill="#e07a4c" />
        </svg>
      </div>
    </div>
  )
}

export function Gate() {
  const api = useHousehold()
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [name, setName] = useState('Our Hearth')
  const [passcode, setPasscode] = useState('')
  const [showPasscode, setShowPasscode] = useState(false)
  const [pending, setPending] = useState(false)
  const short = passcode.trim().length < 8

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (short || pending) return
    setPending(true)
    try {
      if (mode === 'create') await api.createHousehold(name, passcode)
      else await api.joinHousehold(passcode)
    } finally {
      setPending(false)
    }
  }

  return (
    <main className="gate">
      <HearthEmblem />
      <div className="gate-header">
        <span className="kicker">Hearth</span>
        <h1>Open your hearth</h1>
        <p className="meta">One passcode shares chores, dinners, the week, and the inbox across your family&apos;s phones.</p>
      </div>
      <div className="card gate-card stack">
        <div className="seg seg-2" role="tablist" aria-label="Hearth setup mode">
          <button type="button" aria-pressed={mode === 'create'} onClick={() => setMode('create')}>Create</button>
          <button type="button" aria-pressed={mode === 'join'} onClick={() => setMode('join')}>Join</button>
        </div>
        <form className="stack" onSubmit={submit}>
          {mode === 'create' && (
            <label>Household name
              <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Our Hearth" />
            </label>
          )}
          <label>{mode === 'create' ? 'Choose a passcode' : 'Family passcode'}
            <div className="passcode-field">
              <input
                value={passcode}
                onChange={(event) => setPasscode(event.target.value)}
                type={showPasscode ? 'text' : 'password'}
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                minLength={8}
                maxLength={80}
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                className="passcode-toggle"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
              >
                {showPasscode ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>
          <p className="hint" style={{ fontSize: '0.84rem' }}>
            Use a phrase of at least 8 characters. Anyone with it can join your household.
          </p>
          {api.error && <p className="banner alert" role="alert">{api.error}</p>}
          <button className="btn btn-accent" type="submit" disabled={short || pending}>
            {pending ? 'Opening…' : mode === 'create' ? 'Create the hearth' : 'Join the hearth'}
          </button>
        </form>
      </div>
    </main>
  )
}

export function HouseholdWait({ notice }: { notice: string | null }) {
  const api = useHousehold()
  return (
    <main className="gate">
      <HearthEmblem />
      <div className="gate-header">
        <h1>The week didn’t load</h1>
        <p className="meta">{notice ?? 'This phone is signed in, so it will not fill the house with a sample week.'}</p>
      </div>
      <button className="btn btn-accent" type="button" onClick={() => api.retrySync()}>Check again</button>
    </main>
  )
}

export function Loading() {
  return (
    <main className="gate">
      <HearthEmblem pulse />
      <div className="gate-header">
        <h1>Lighting the hearth…</h1>
        <p className="meta">Checking whether the family cottage is connected.</p>
      </div>
    </main>
  )
}
