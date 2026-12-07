import type { CSSProperties, ReactNode } from 'react'

export type ManorRoomId = 'home' | 'kitchen' | 'quests' | 'calendar' | 'parlor'

export const ROOM_ART: Record<Exclude<ManorRoomId, 'home'>, string> = {
  kitchen: '/assets/flagship/room-kitchen.webp',
  quests: '/assets/flagship/room-quests.webp',
  calendar: '/assets/flagship/room-calendar.webp',
  parlor: '/assets/flagship/room-parlor.webp',
}

export interface ManorDioramaProps {
  isNight: boolean
  isEvening: boolean
  dateLabel: string
  greetingText: string
  weatherLabel: string | null
  choresDone: number
  choresTotal: number
  choresPct: number
  tonightLabel: string | null
  groceriesLeft: number
  nextEventLabel: string | null
  eventsCount: number
  unreadCount: number
  mailCount: number
  onEnterRoom: (room: Exclude<ManorRoomId, 'home'>) => void
  onOpenMailbox: () => void
}

/**
 * Full-bleed Nano Banana Pro Painted Storybook Cottage Diorama.
 * Smoothly cross-fades pixel-for-pixel between sunlit Day and Starlit Firefly Night,
 * with delicate living atmospheric light/fireflies/chimney wisps and live interactive
 * hotspots anchored directly onto the painted mailbox and cottage windows.
 */
export function ManorDiorama(p: ManorDioramaProps) {
  return (
    <section
      className={`manor-diorama${p.isNight ? ' is-night' : p.isEvening ? ' is-evening' : ' is-day'}`}
      aria-label="Hearth Manor Painted Cottage"
    >
      <div className="manor-diorama-canvas">
        <img
          src="/assets/flagship/manor-day.webp"
          alt="Hearth Manor cottage in warm morning sunlight"
          className="manor-art-layer is-day-art"
        />
        <img
          src="/assets/flagship/manor-night.webp"
          alt="Hearth Manor cottage under a starry moonlit sky"
          className={`manor-art-layer is-night-art${p.isNight ? ' is-visible' : ''}`}
        />

        {/* Delicate Living Atmosphere: Drifting Chimney Wisps + Fireflies / Golden Sunbeams */}
        <div className="manor-atmo" aria-hidden="true">
          <span className="manor-wisp w1" />
          <span className="manor-wisp w2" />
          <span className="manor-wisp w3" />
          {p.isNight ? (
            <>
              <i className="manor-orb o1" />
              <i className="manor-orb o2" />
              <i className="manor-orb o3" />
              <i className="manor-orb o4" />
              <i className="manor-orb o5" />
            </>
          ) : (
            <span className="manor-sun-ray" />
          )}
        </div>

        {/* Interactive Hotspot anchored over the Painted Wooden Mailbox */}
        <button
          type="button"
          className={`manor-pin-mailbox${p.mailCount > 0 ? ' has-mail' : ''}`}
          onClick={p.onOpenMailbox}
          aria-label={p.mailCount > 0 ? `Open Mailbox (${p.mailCount} waiting)` : 'Open Mailbox'}
          title="Open Manor Mailbox"
        >
          <span className="manor-pin-ring" />
          <span className="manor-pin-dot">{p.mailCount > 0 ? p.mailCount : '✉'}</span>
        </button>

        {/* Interactive Hotspot anchored over the Painted Glowing Cottage Door */}
        <button
          type="button"
          className="manor-pin-door"
          onClick={() => p.onEnterRoom('parlor')}
          aria-label="Step inside Hearth Parlor"
          title="Enter Hearth Parlor"
        >
          <span className="manor-pin-ring" />
          <span className="manor-pin-dot">{p.unreadCount > 0 ? p.unreadCount : '✦'}</span>
        </button>

        {/* Soft Top-Left Sky Gradient for Razor-Sharp Greeting Readability */}
        <div className="manor-sky-scrim" aria-hidden="true" />
      </div>

      {/* Greeting + Date + Weather in Top-Left Open Sky */}
      <div className="manor-sky-overlay">
        <span className="manor-sky-date">{p.dateLabel}</span>
        <h1>{p.greetingText}</h1>
        {p.weatherLabel && <span className="manor-sky-wx">{p.weatherLabel}</span>}
      </div>
    </section>
  )
}

/** Painted Carved-Oak Fireplace Medallion with live-reactive firelight glow. */
export function HearthFlameGauge({ pct, done, total }: { pct: number; done: number; total: number }) {
  const allDone = total > 0 && done === total
  const warmth = total === 0 ? 0.65 : 0.35 + (pct / 100) * 0.65
  return (
    <div
      className={`manor-flame-medallion${allDone ? ' is-blazing' : ''}`}
      style={{ '--warmth': warmth.toFixed(2) } as CSSProperties}
      aria-hidden="true"
    >
      <img src="/assets/flagship/badge-hearth.webp" alt="" className="manor-hearth-img" />
      <span className="manor-hearth-flicker" />
    </div>
  )
}

/** Tactile Royal Wax Seal using our painted glossy crimson-and-gold wax seal asset (+ 8-ray starburst). */
export function WaxSealStamp({
  done,
  bursting,
  label,
  onClick,
}: {
  done: boolean
  bursting: boolean
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      className={`manor-wax-seal${done ? ' is-sealed' : ''}${bursting ? ' is-bursting' : ''}`}
      onClick={onClick}
      aria-pressed={done}
      aria-label={label}
    >
      {done ? (
        <span className="manor-wax-art-wrap">
          <img src="/assets/flagship/badge-wax-seal.webp" alt="" className="manor-wax-img" />
        </span>
      ) : (
        <span className="manor-wax-empty" aria-hidden="true">
          <span>★</span>
        </span>
      )}
      {bursting && (
        <span className="manor-starburst" aria-hidden="true">
          <i /><i /><i /><i /><i /><i /><i /><i />
        </span>
      )}
    </button>
  )
}

/** Painted Studio-Ghibli Woven Wicker Market Basket Progress Card. */
export function WickerBasketMeter({ checked, total }: { checked: number; total: number }) {
  const pct = total > 0 ? Math.round((checked / total) * 100) : 0
  return (
    <div className="manor-basket-meter">
      <div className="manor-basket-art">
        <img src="/assets/flagship/badge-basket.webp" alt="" />
      </div>
      <div className="manor-basket-copy">
        <div className="manor-basket-top">
          <strong>Market Basket</strong>
          <span>{total === 0 ? 'Empty' : `${checked} of ${total} in basket`}</span>
        </div>
        <div className="manor-basket-track">
          <i style={{ width: `${pct}%` }} />
        </div>
      </div>
    </div>
  )
}

/** Full-Bleed Cinematic Painted Room Hero Banner with breathing parallax & frosted back pill. */
export function RoomHeroBanner({
  room,
  title,
  subtitle,
  onBack,
  rightSlot,
}: {
  room: Exclude<ManorRoomId, 'home'>
  title: string
  subtitle: string
  onBack: () => void
  rightSlot?: ReactNode
}) {
  return (
    <header className={`manor-room-hero is-${room}`}>
      <img src={ROOM_ART[room]} alt="" className="manor-room-hero-img" />
      <div className="manor-room-hero-scrim" aria-hidden="true" />
      <div className="manor-room-hero-inner">
        <button type="button" className="manor-back-pill" onClick={onBack}>
          ← Manor
        </button>
        <div className="manor-room-hero-copy">
          <h2>{title}</h2>
          <span>{subtitle}</span>
        </div>
        {rightSlot && <div className="manor-room-hero-right">{rightSlot}</div>}
      </div>
    </header>
  )
}

/** Minimal geometric UI icons for the carved-wood bottom dock (standard UI navigation icons). */
export function DockIcon({ kind, active }: { kind: ManorRoomId; active: boolean }) {
  const stroke = active ? '#256946' : '#6c6257'
  const fill = active ? '#bce8cb' : 'rgba(140, 120, 96, 0.14)'
  if (kind === 'home') {
    return (
      <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
        <path d="M4 13.5 L14 5 L24 13.5" fill="none" stroke="#fffdf7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M7 12.5 V22.5 H21 V12.5" fill="rgba(255,253,247,0.2)" stroke="#fffdf7" strokeWidth="2.2" strokeLinejoin="round" />
        <rect x="12" y="16" width="4" height="6.5" rx="1.5" fill="#ffe17d" />
      </svg>
    )
  }
  if (kind === 'quests') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <polygon points="12,2.5 14.9,8.5 21.5,9.4 16.7,14 17.9,20.5 12,17.3 6.1,20.5 7.3,14 2.5,9.4 9.1,8.5" fill={active ? '#f6c445' : fill} stroke={active ? '#b57b10' : stroke} strokeWidth="1.9" strokeLinejoin="round" />
      </svg>
    )
  }
  if (kind === 'kitchen') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d="M4 12 H20 V17 C20 19.2 18.2 21 16 21 H8 C5.8 21 4 19.2 4 17 Z" fill={active ? '#f5b878' : fill} stroke={active ? '#a8531b' : stroke} strokeWidth="1.9" strokeLinejoin="round" />
        <path d="M3 12 H21" stroke={active ? '#a8531b' : stroke} strokeWidth="2" strokeLinecap="round" />
        <path d="M9 8 Q8 6 10 4.5 M15 8 Q14 6 16 4.5" fill="none" stroke={active ? '#d66827' : stroke} strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    )
  }
  if (kind === 'calendar') {
    return (
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <rect x="3.5" y="5" width="17" height="15.5" rx="3" fill={active ? '#c4e3fa' : fill} stroke={active ? '#2c6da3' : stroke} strokeWidth="1.9" />
        <path d="M3.5 10 H20.5 M8 3 V6.5 M16 3 V6.5" stroke={active ? '#2c6da3' : stroke} strokeWidth="1.9" strokeLinecap="round" />
        <circle cx="9" cy="14.5" r="1.4" fill={active ? '#2c6da3' : stroke} />
        <circle cx="15" cy="14.5" r="1.4" fill={active ? '#e05347' : stroke} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M4 11.5 C4 7.3 7.6 4.5 12 4.5 C16.4 4.5 20 7.3 20 11.5 C20 15.7 16.4 18.5 12 18.5 C10.7 18.5 9.5 18.3 8.4 17.8 L4.5 19.5 L5.7 16 C4.6 14.7 4 13.2 4 11.5 Z" fill={active ? '#f0cceb' : fill} stroke={active ? '#8c3f7e' : stroke} strokeWidth="1.9" strokeLinejoin="round" />
      <circle cx="9.5" cy="11.5" r="1.1" fill={active ? '#8c3f7e' : stroke} />
      <circle cx="14.5" cy="11.5" r="1.1" fill={active ? '#8c3f7e' : stroke} />
    </svg>
  )
}
