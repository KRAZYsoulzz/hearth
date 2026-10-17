import { useState, type FormEvent } from 'react'
import { useHousehold } from '../state/HouseholdContext.tsx'

export function Gate() {
  const api = useHousehold()
  const [mode, setMode] = useState<'create' | 'join'>('create')
  const [name, setName] = useState('Our Hearth')
  const [passcode, setPasscode] = useState('')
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
      <div className="gate-art" aria-hidden="true"><span /></div>
      <h1>Open your hearth</h1>
      <p>One passcode shares chores, dinners, the week, and the inbox across the family's phones.</p>
      <div className="seg">
        <button type="button" aria-pressed={mode === 'create'} onClick={() => setMode('create')}>Create</button>
        <button type="button" aria-pressed={mode === 'join'} onClick={() => setMode('join')}>Join</button>
      </div>
      <form onSubmit={submit}>
        {mode === 'create' && (
          <label>Household name
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
          </label>
        )}
        <label>{mode === 'create' ? 'Choose a passcode' : 'Family passcode'}
          <input value={passcode} onChange={(event) => setPasscode(event.target.value)} type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} minLength={8} maxLength={80} />
        </label>
        <p className="hint">Use a phrase of at least 8 characters. Anyone with it can join.</p>
        {api.error && <p className="banner" role="alert">{api.error}</p>}
        <button className="btn" type="submit" disabled={short || pending}>{pending ? 'Opening…' : mode === 'create' ? 'Create the hearth' : 'Join the hearth'}</button>
      </form>
    </main>
  )
}

export function HouseholdWait({ notice }: { notice: string | null }) {
  const api = useHousehold()
  return (
    <main className="gate">
      <div className="gate-art" aria-hidden="true"><span /></div>
      <h1>The week didn’t load</h1>
      <p>{notice ?? 'This phone is signed in, so it will not fill the house with a sample week.'}</p>
      <button className="btn" type="button" onClick={() => api.retrySync()}>Check again</button>
    </main>
  )
}

export function Loading() {
  return (
    <main className="gate">
      <div className="gate-art" aria-hidden="true"><span /></div>
      <h1>Lighting the hearth…</h1>
      <p>Checking whether the family cottage is connected.</p>
    </main>
  )
}
