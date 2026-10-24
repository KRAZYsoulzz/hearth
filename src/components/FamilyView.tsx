import { useEffect, useState } from 'react'
import { AVATAR_LABELS, PICKER_AVATARS, COLORS, type AvatarId } from '../types.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { fetchOtherHouseholds } from '../lib/supabase.ts'
import { getPersonSyncPref, setPersonSyncPref } from '../lib/storage.ts'
import { FamilySharePicker } from './bits.tsx'
import { Face } from './Face.tsx'

export function FamilyView() {
  const api = useHousehold()
  const data = api.data
  const [selectedId, setSelectedId] = useState<string | 'add' | null>(null)
  const [editingHouseName, setEditingHouseName] = useState(false)
  const [houseDraft, setHouseDraft] = useState('')
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLORS[1])
  const [avatar, setAvatar] = useState<AvatarId>('man')
  const [confirm, setConfirm] = useState(false)

  if (!data) return null
  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const namesSummary = people.map((p) => p.name).join(', ')
  const selectedPerson = selectedId && selectedId !== 'add' ? people.find((p) => p.id === selectedId) : null

  function startEditHouseName() {
    setHouseDraft(data?.household.name ?? '')
    setEditingHouseName(true)
  }

  function saveHouseName() {
    const trimmed = houseDraft.trim()
    if (trimmed && trimmed !== data?.household.name) {
      api.renameHousehold(trimmed)
    }
    setEditingHouseName(false)
  }

  return (
    <div className="stack">
      <div className="card" style={{ padding: '14px 16px' }}>
        <p className="kicker" style={{ marginBottom: '4px' }}>Household</p>
        {editingHouseName ? (
          <form
            className="stack"
            style={{ gap: '8px' }}
            onSubmit={(e) => {
              e.preventDefault()
              saveHouseName()
            }}
          >
            <input
              value={houseDraft}
              onChange={(e) => setHouseDraft(e.target.value)}
              autoFocus
              aria-label="Household name"
            />
            <div className="row-actions" style={{ justifyContent: 'flex-start' }}>
              <button className="btn" type="submit" style={{ minHeight: '36px', padding: '0 14px' }}>
                Save
              </button>
              <button
                className="text-btn"
                type="button"
                onClick={() => setEditingHouseName(false)}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <h2 style={{ margin: 0, fontSize: '1.4rem' }}>{data.household.name}</h2>
            <button
              className="icon-btn"
              type="button"
              onClick={startEditHouseName}
              aria-label="Rename household"
              title="Rename household"
              style={{
                border: '1px solid var(--line)',
                background: '#fffaf4',
                borderRadius: '999px',
                width: '34px',
                height: '34px',
                display: 'grid',
                placeItems: 'center',
                fontSize: '0.9rem',
                cursor: 'pointer',
              }}
            >
              ✏️
            </button>
          </div>
        )}
      </div>

      <section className="stack" style={{ gap: '10px' }}>
        <div>
          <h2>Our people</h2>
          <p className="hint">
            {namesSummary ? `${namesSummary} share one list.` : 'Your family shares one list.'} Tap anyone below to customize their look, or tap + to add someone.
          </p>
        </div>

        <div
          role="group"
          aria-label="Family members"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '14px',
            padding: '6px 2px',
          }}
        >
          {people.map((person) => {
            const isSelected = selectedId === person.id
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => setSelectedId(isSelected ? null : person.id)}
                aria-expanded={isSelected}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  cursor: 'pointer',
                  minWidth: '72px',
                }}
              >
                <span
                  style={{
                    width: '68px',
                    height: '68px',
                    borderRadius: '50%',
                    background: isSelected ? '#fff6df' : 'var(--card)',
                    border: isSelected ? `3px solid ${person.color}` : `2px solid ${person.color}66`,
                    boxShadow: isSelected ? `0 0 0 3px ${person.color}33, var(--shadow)` : 'var(--shadow)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    transform: isSelected ? 'scale(1.05)' : 'scale(1)',
                    position: 'relative',
                  }}
                >
                  <Face avatar={person.avatar} color={person.color} size={48} bob={isSelected} />
                </span>
                <span
                  style={{
                    fontSize: '0.9rem',
                    fontWeight: isSelected ? 800 : 700,
                    color: isSelected ? '#8a4b32' : 'var(--ink)',
                  }}
                >
                  {person.name}
                </span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => setSelectedId(selectedId === 'add' ? null : 'add')}
            aria-expanded={selectedId === 'add'}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '6px',
              background: 'transparent',
              border: 0,
              padding: 0,
              cursor: 'pointer',
              minWidth: '72px',
            }}
          >
            <span
              style={{
                width: '68px',
                height: '68px',
                borderRadius: '50%',
                background: selectedId === 'add' ? '#fff6df' : '#fffaf4',
                border: selectedId === 'add' ? '2.5px solid #8a4b32' : '2px dashed var(--line)',
                boxShadow: 'var(--shadow)',
                display: 'grid',
                placeItems: 'center',
                fontSize: '1.75rem',
                fontWeight: 600,
                color: '#8a4b32',
                lineHeight: 1,
              }}
            >
              +
            </span>
            <span
              style={{
                fontSize: '0.9rem',
                fontWeight: selectedId === 'add' ? 800 : 600,
                color: 'var(--soft)',
              }}
            >
              Add
            </span>
          </button>
        </div>

        {selectedPerson && (
          <PersonEditor
            key={selectedPerson.id}
            id={selectedPerson.id}
            onClose={() => setSelectedId(null)}
          />
        )}

        {selectedId === 'add' && (
          <form
            className="card stack"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) return
              api.addPerson({ name: name.trim(), color, avatar })
              setName('')
              setSelectedId(null)
            }}
          >
            <div className="section-row">
              <h3>Add someone</h3>
              <button className="text-btn" type="button" onClick={() => setSelectedId(null)}>
                Cancel
              </button>
            </div>
            <label>
              Name
              <input
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Type their name..."
                autoFocus
                required
              />
            </label>
            <AvatarPicker avatar={avatar} color={color} onChange={setAvatar} />
            <ColorPicker color={color} onChange={setColor} />
            <button className="btn" type="submit">
              Add person
            </button>
          </form>
        )}
      </section>

      <div className="section-row" style={{ marginTop: '6px' }}>
        <p className="pill">{api.mode === 'local' ? 'On this phone' : 'Synced with the family'}</p>
        <button className="btn secondary" type="button" onClick={() => api.retrySync()}>
          Check family sync
        </button>
      </div>
      {api.notice && <p className="hint">{api.notice}</p>}
      {api.mode === 'local' &&
        (confirm ? (
          <div className="row-actions">
            <button className="btn danger" type="button" onClick={() => api.restoreLocal()}>
              Restore starter week
            </button>
            <button className="text-btn" type="button" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </div>
        ) : (
          <button className="text-btn" type="button" onClick={() => setConfirm(true)}>
            Restore starter week
          </button>
        ))}
    </div>
  )
}

function PersonEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useHousehold()
  const person = api.data?.people.find((item) => item.id === id)
  const myHouseholdId = api.data?.household.id
  const [name, setName] = useState(person?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const [otherHouseholds, setOtherHouseholds] = useState<Array<{ id: string; name: string }>>([])
  const [syncPref, setSyncPref] = useState(() => getPersonSyncPref(id))

  useEffect(() => {
    if (myHouseholdId) {
      fetchOtherHouseholds(myHouseholdId).then(setOtherHouseholds).catch(() => {})
    }
  }, [myHouseholdId])

  if (!person) return null

  function handleToggleSync(enabled: boolean) {
    const nextIds =
      enabled && syncPref.householdIds.length === 0 && otherHouseholds.length > 0
        ? [otherHouseholds[0].id]
        : syncPref.householdIds
    const nextPref = { enabled, householdIds: nextIds }
    setSyncPref(nextPref)
    setPersonSyncPref(id, nextPref)
    const scope = enabled ? (nextIds.length > 1 ? 'multi' : 'household') : 'private'
    const targetId = enabled && nextIds.length === 1 ? nextIds[0] : null
    const targetIds = enabled && nextIds.length > 1 ? nextIds : []
    api.syncPersonEvents(id, scope, targetId, targetIds)
  }

  function handleChangeHouseholdIds(householdIds: string[]) {
    const nextPref = { enabled: syncPref.enabled && householdIds.length > 0, householdIds }
    setSyncPref(nextPref)
    setPersonSyncPref(id, nextPref)
    const scope = nextPref.enabled ? (householdIds.length > 1 ? 'multi' : 'household') : 'private'
    const targetId = nextPref.enabled && householdIds.length === 1 ? householdIds[0] : null
    const targetIds = nextPref.enabled && householdIds.length > 1 ? householdIds : []
    api.syncPersonEvents(id, scope, targetId, targetIds)
  }

  return (
    <article className="card stack">
      <div className="section-row">
        <h3>Edit {person.name}</h3>
        <button className="text-btn" type="button" onClick={onClose}>
          Done
        </button>
      </div>
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== person.name) api.updatePerson(id, { name })
          }}
        />
      </label>
      <AvatarPicker
        avatar={person.avatar}
        color={person.color}
        onChange={(avatar) => api.updatePerson(id, { avatar })}
      />
      <ColorPicker color={person.color} onChange={(color) => api.updatePerson(id, { color })} />
      <div className="card stack" style={{ padding: '12px 14px', background: '#fffdfa', border: '1px solid var(--line)' }}>
        <p className="kicker" style={{ margin: 0 }}>Calendar Sync</p>
        <FamilySharePicker
          enabled={syncPref.enabled}
          onToggleEnabled={handleToggleSync}
          selectedHouseholdIds={syncPref.householdIds}
          onChangeSelectedHouseholdIds={handleChangeHouseholdIds}
          otherHouseholds={otherHouseholds}
          label={`Sync ${person.name}'s events with other families`}
        />
        <p className="hint" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
          When enabled, all plans for {person.name} automatically sync with the selected families.
        </p>
      </div>
      {confirm ? (
        <div className="row-actions">
          <button
            className="btn danger"
            type="button"
            onClick={() => {
              api.removePerson(id)
              onClose()
            }}
          >
            Remove {person.name}
          </button>
          <button className="text-btn" type="button" onClick={() => setConfirm(false)}>
            Keep
          </button>
        </div>
      ) : (
        <button className="text-btn" type="button" onClick={() => setConfirm(true)}>
          Remove {person.name}
        </button>
      )}
    </article>
  )
}

function AvatarPicker({ avatar, color, onChange }: { avatar: AvatarId; color: string; onChange: (avatar: AvatarId) => void }) {
  const customAvatar = !PICKER_AVATARS.includes(avatar as never) ? avatar : null
  return (
    <div className="chips" role="group" aria-label="Avatar">
      {customAvatar && (
        <button
          type="button"
          className="chip"
          aria-pressed={avatar === customAvatar}
          onClick={() => onChange(customAvatar)}
        >
          <Face avatar={customAvatar} color={color} size={32} />
          Custom
        </button>
      )}
      {PICKER_AVATARS.map((item) => (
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
        <button
          key={item}
          type="button"
          aria-label={item}
          aria-pressed={color.toLowerCase() === item.toLowerCase()}
          style={{ background: item }}
          onClick={() => onChange(item)}
        />
      ))}
    </div>
  )
}
