import { useState } from 'react'
import { AVATAR_LABELS, AVATARS, COLORS, type AvatarId } from '../types.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { Face } from './Face.tsx'

export function FamilyView({ onOpenCarry, onOpenOptions }: { onOpenCarry: () => void; onOpenOptions?: () => void }) {
  const api = useHousehold()
  const data = api.data
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLORS[3])
  const [avatar, setAvatar] = useState<AvatarId>('sprout')
  const [confirm, setConfirm] = useState(false)
  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  return (
    <div className="stack">
      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
        <button className="btn secondary" type="button" onClick={onOpenCarry} style={{ flex: 1, minWidth: '160px' }}>
          Calendar feed & web push
        </button>
        {onOpenOptions && (
          <button className="btn secondary" type="button" onClick={onOpenOptions} style={{ flex: 1, minWidth: '160px' }}>
            ⚙️ Device options & sync
          </button>
        )}
      </div>
      <h2>Our people</h2>
      <p className="hint">Gage, Alexa, and Lilah share one list. Chores, dinners, the week, reminders, and the inbox all use these names.</p>
      <label>Household name
        <input defaultValue={data.household.name} key={data.household.name} onBlur={(event) => api.renameHousehold(event.target.value)} />
      </label>
      {people.map((person) => <PersonEditor key={person.id} id={person.id} />)}
      <form className="card stack" onSubmit={(event) => { event.preventDefault(); api.addPerson({ name, color, avatar }); setName('') }}>
        <h3>Add someone</h3>
        <label>Name
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <AvatarPicker avatar={avatar} color={color} onChange={setAvatar} />
        <ColorPicker color={color} onChange={setColor} />
        <button className="btn" type="submit">Add</button>
      </form>
      <p className="pill">{api.mode === 'local' ? 'On this phone' : 'Synced with the family'}</p>
      {api.notice && <p className="hint">{api.notice}</p>}
      <button className="btn secondary" type="button" onClick={() => api.retrySync()}>Check family sync</button>
      {api.mode === 'local' && (
        confirm ? (
          <div className="row-actions">
            <button className="btn danger" type="button" onClick={() => api.restoreLocal()}>Restore starter week</button>
            <button className="text-btn" type="button" onClick={() => setConfirm(false)}>Keep</button>
          </div>
        ) : <button className="text-btn" type="button" onClick={() => setConfirm(true)}>Restore starter week</button>
      )}
    </div>
  )
}

function PersonEditor({ id }: { id: string }) {
  const api = useHousehold()
  const person = api.data?.people.find((item) => item.id === id)
  const [name, setName] = useState(person?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  if (!person) return null
  return (
    <article className="card stack">
      <label>Name
        <input value={name} onChange={(event) => setName(event.target.value)} onBlur={() => { if (name.trim() && name.trim() !== person.name) api.updatePerson(id, { name }) }} />
      </label>
      <AvatarPicker avatar={person.avatar} color={person.color} onChange={(avatar) => api.updatePerson(id, { avatar })} />
      <ColorPicker color={person.color} onChange={(color) => api.updatePerson(id, { color })} />
      {confirm ? (
        <div className="row-actions">
          <button className="btn danger" type="button" onClick={() => api.removePerson(id)}>Remove {person.name}</button>
          <button className="text-btn" type="button" onClick={() => setConfirm(false)}>Keep</button>
        </div>
      ) : <button className="text-btn" type="button" onClick={() => setConfirm(true)}>Remove</button>}
    </article>
  )
}

function AvatarPicker({ avatar, color, onChange }: { avatar: AvatarId; color: string; onChange: (avatar: AvatarId) => void }) {
  return (
    <div className="chips" role="group" aria-label="Avatar">
      {AVATARS.map((item) => (
        <button key={item} type="button" className="chip" aria-pressed={avatar === item} onClick={() => onChange(item)}>
          <Face avatar={item} color={color} size={32} />
          {AVATAR_LABELS[item]}
        </button>
      ))}
    </div>
  )
}

function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Color">
      {COLORS.map((item) => (
        <button key={item} type="button" aria-label={item} aria-pressed={color.toLowerCase() === item.toLowerCase()} style={{ background: item }} onClick={() => onChange(item)} />
      ))}
    </div>
  )
}
