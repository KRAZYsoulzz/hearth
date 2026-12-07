import { EXPERIENCES, type ExperienceId } from '../lib/experience.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import { Sheet } from './bits.tsx'

function ExperienceThumb({ id }: { id: ExperienceId }) {
  if (id === 'kitchen') {
    return (
      <div className="exp-thumb exp-thumb-kitchen" aria-hidden="true">
        <div className="exp-th-masthead" />
        <div className="exp-th-row">
          <div className="exp-th-ticket">
            <span className="exp-th-stamp">DONE</span>
          </div>
          <div className="exp-th-col">
            <span className="exp-th-note" />
            <span className="exp-th-note short" />
          </div>
        </div>
        <div className="exp-th-dock">
          <span className="exp-th-fab">+</span>
        </div>
      </div>
    )
  }
  if (id === 'glass') {
    return (
      <div className="exp-thumb exp-thumb-glass" aria-hidden="true">
        <div className="exp-th-bento">
          <div className="exp-th-ring-box"><span className="exp-th-ring" /></div>
          <div className="exp-th-glow-box" />
        </div>
        <div className="exp-th-bar-wide" />
        <div className="exp-th-island" />
      </div>
    )
  }
  if (id === 'os') {
    return (
      <div className="exp-thumb exp-thumb-os" aria-hidden="true">
        <div className="exp-th-ticker" />
        <div className="exp-th-rail">
          <div className="exp-th-rail-line" />
          <div className="exp-th-rail-rows">
            <span className="exp-th-rail-item" />
            <span className="exp-th-rail-item accent" />
            <span className="exp-th-rail-item" />
          </div>
        </div>
        <div className="exp-th-bars">
          <i style={{ height: '55%' }} />
          <i style={{ height: '90%' }} className="is-hot" />
          <i style={{ height: '40%' }} />
          <i style={{ height: '75%' }} />
        </div>
      </div>
    )
  }
  if (id === 'storybook') {
    return (
      <div className="exp-thumb exp-thumb-storybook" aria-hidden="true">
        <div className="exp-th-arch">
          <span className="exp-th-flame" />
        </div>
        <div className="exp-th-scroll-card">
          <span className="exp-th-seal">★</span>
        </div>
        <div className="exp-th-ribbon" />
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
            className={`exp-card${active ? ' is-active' : ''}`}
            onClick={() => {
              setExperience(item.id)
              onSelect?.(item.id)
            }}
          >
            <ExperienceThumb id={item.id} />
            <div className="exp-card-body">
              <div className="exp-card-top">
                <strong>{item.name}</strong>
                <span className="exp-card-badge">{active ? '✓ Active' : item.badge}</span>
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
    <Sheet open={open} title="App Style & Layout" onClose={onClose}>
      <div className="stack" style={{ gap: '12px' }}>
        <p className="meta" style={{ fontSize: '0.84rem' }}>
          Saved on this phone · Light &amp; Dark mode work in every style.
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
