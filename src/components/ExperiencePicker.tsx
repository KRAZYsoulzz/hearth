import { EXPERIENCES, type ExperienceId } from '../lib/experience.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import { Sheet } from './bits.tsx'

function ExperienceThumb({ id }: { id: ExperienceId }) {
  if (id === 'house') {
    return (
      <div className="exp-thumb exp-thumb-manor" aria-hidden="true">
        <img src="/assets/flagship/manor-day.webp" alt="" className="exp-th-manor-day" />
        <img src="/assets/flagship/manor-night.webp" alt="" className="exp-th-manor-night" />
        <span className="exp-th-manor-scrim" />
      </div>
    )
  }
  if (id === 'fridge') {
    return (
      <div className="exp-thumb exp-thumb-fridge" aria-hidden="true">
        <div className="exp-th-magnets">
          <i style={{ background: '#e05a47' }} />
          <i style={{ background: '#3c91e6' }} />
          <i style={{ background: '#f4b942' }} />
          <i style={{ background: '#41a86d' }} />
        </div>
        <div className="exp-th-fridge-grid">
          <span className="exp-th-chalk" />
          <span className="exp-th-postit">DONE</span>
        </div>
        <div className="exp-th-tabs-brass" />
      </div>
    )
  }
  if (id === 'pocket') {
    return (
      <div className="exp-thumb exp-thumb-pocket" aria-hidden="true">
        <div className="exp-th-oled">
          <span />
          <i />
        </div>
        <div className="exp-th-keys">
          <b className="is-hot" />
          <b />
          <b />
          <b />
        </div>
        <div className="exp-th-leds">
          <i style={{ height: '45%' }} />
          <i style={{ height: '85%' }} className="is-hot" />
          <i style={{ height: '65%' }} className="is-green" />
          <i style={{ height: '30%' }} />
        </div>
      </div>
    )
  }
  return (
    <div className="exp-thumb exp-thumb-classic" aria-hidden="true">
      <div className="exp-th-tiles">
        <span />
        <span className="warm" />
        <span />
      </div>
      <div className="exp-th-card" />
      <div className="exp-th-tabbar" />
    </div>
  )
}

export function ExperienceGrid({ onSelect }: { onSelect?: (id: ExperienceId) => void }) {
  const { experience, setExperience } = useExperience()
  return (
    <div className="exp-grid" role="radiogroup" aria-label="App layout and style">
      {EXPERIENCES.map((item) => {
        const active = experience === item.id
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`exp-card${active ? ' is-active' : ''}${item.id === 'house' ? ' is-flagship' : ''}`}
            onClick={() => {
              setExperience(item.id)
              onSelect?.(item.id)
            }}
          >
            <ExperienceThumb id={item.id} />
            <div className="exp-card-body">
              <div className="exp-card-top">
                <strong>{item.name}</strong>
                <span className={`exp-card-badge${item.id === 'house' && !active ? ' is-gold' : ''}`}>
                  {active ? '✓ Active' : item.badge}
                </span>
              </div>
              <span className="exp-card-tag">{item.tagline}</span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function ExperienceSheet({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Sheet open={open} title="Choose Your Hearth" onClose={onClose}>
      <div className="stack" style={{ gap: '12px' }}>
        <p className="meta" style={{ fontSize: '0.84rem' }}>
          4 completely different builds — same family data, Light &amp; Dark in every one.
        </p>
        <ExperienceGrid onSelect={() => onClose()} />
      </div>
    </Sheet>
  )
}

export function PaletteIcon({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="13.5" cy="6.5" r="0.7" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r="0.7" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r="0.7" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r="0.7" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
    </svg>
  )
}
