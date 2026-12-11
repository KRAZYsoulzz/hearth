import type { ReactNode } from 'react'
import type { Person, Tab } from '../types.ts'
import { GearIcon } from './bits.tsx'
import { PaletteIcon } from './ExperiencePicker.tsx'
import { Face } from './Face.tsx'
import { HearthGlassLayer, HearthGlassLens } from './HearthGlass.tsx'

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'chores', label: 'Chores' },
  { id: 'meals', label: 'Meals' },
  { id: 'week', label: 'Week' },
  { id: 'us', label: 'Us' },
]

export function TabBar({
  tab,
  badge,
  onChange,
  onQuickAdd,
  householdName,
  people,
  onOpenFamily,
  syncLabel,
  isLocal,
  refreshing,
  onRefresh,
  onOpenStyle,
  onOpenOptions,
  isCustomStyle,
  desktop = false,
}: {
  tab: Tab
  badge: number
  onChange: (tab: Tab) => void
  onQuickAdd?: () => void
  householdName?: string
  people?: Person[]
  onOpenFamily?: () => void
  syncLabel?: string
  isLocal?: boolean
  refreshing?: boolean
  onRefresh?: () => void
  onOpenStyle?: () => void
  onOpenOptions?: () => void
  isCustomStyle?: boolean
  desktop?: boolean
}) {
  return (
    <div className="dock-bar">
      <div className="desk-rail-brand" aria-hidden="false">
        <div className="desk-rail-mark" aria-hidden="true">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5H14.5v-5.5h-5v5.5H5.5A1.5 1.5 0 0 1 4 19v-7.8z" />
          </svg>
        </div>
        <div className="desk-rail-titles">
          <span className="desk-rail-wordmark">Hearth</span>
          {householdName && <span className="desk-rail-house">{householdName}</span>}
        </div>
      </div>

      <nav className="tabs" role="tablist" aria-label="Sections" data-glass-host={desktop ? undefined : ''}>
        {!desktop && <HearthGlassLayer variant="dock" />}
        {!desktop && <HearthGlassLens value={tab} />}
        {TABS.map((item) => {
          const isActive = tab === item.id
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => onChange(item.id)}
            >
              {!desktop && isActive && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
              <span className="tab-inner">
                <span className="tab-icon">
                  <Icon name={item.id} active={isActive} />
                  {item.id === 'us' && badge > 0 && <em>{badge > 9 ? '9+' : badge}</em>}
                </span>
                <span className="tab-label">{item.label}</span>
              </span>
            </button>
          )
        })}
      </nav>

      {onQuickAdd && (
        <button
          type="button"
          className="dock-fab"
          data-glass-host={desktop ? undefined : ''}
          onClick={onQuickAdd}
          aria-label="Quick add"
          title="Quick add"
        >
          {!desktop && <HearthGlassLayer variant="fab" />}
          <span className="dock-fab-icon" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          <span className="dock-fab-label">Quick Add</span>
        </button>
      )}

      {people && people.length > 0 && (
        <div className="desk-rail-roster">
          <div className="desk-rail-section-head">
            <span>Household</span>
            {onOpenFamily && (
              <button type="button" className="desk-rail-link" onClick={onOpenFamily}>
                Manage
              </button>
            )}
          </div>
          <div className="desk-rail-avatars">
            {people.slice(0, 6).map((person) => (
              <button
                key={person.id}
                type="button"
                className="desk-rail-person"
                onClick={() => onOpenFamily?.()}
                title={person.name}
              >
                <span className="desk-rail-avatar" style={{ borderColor: person.color }}>
                  <Face avatar={person.avatar} photoPath={person.avatarPhotoPath} color={person.color} size={26} />
                </span>
                <span className="desk-rail-person-name">{person.name}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {(onRefresh || onOpenStyle || onOpenOptions) && (
        <div className="desk-rail-footer">
          {onRefresh && (
            <button
              type="button"
              className={`desk-rail-sync${isLocal ? ' is-local' : ''}${refreshing ? ' is-syncing' : ''}`}
              onClick={onRefresh}
              title="Refresh household data"
            >
              {refreshing ? (
                <svg className="sync-spin" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <polyline points="21 3 21 9 15 9" />
                </svg>
              ) : (
                <i className="sync-dot" aria-hidden="true" />
              )}
              <span>{syncLabel || 'Synced'}</span>
            </button>
          )}
          <div className="desk-rail-tools">
            {onOpenStyle && (
              <button
                type="button"
                className={`desk-rail-tool-btn${isCustomStyle ? ' is-custom' : ''}`}
                onClick={onOpenStyle}
                aria-label="Switch app style and layout"
                title="Switch app style"
              >
                <PaletteIcon size={16} />
              </button>
            )}
            {onOpenOptions && (
              <button
                type="button"
                className="desk-rail-tool-btn"
                onClick={onOpenOptions}
                aria-label="Options and settings"
                title="Options and settings"
              >
                <GearIcon size={16} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function Icon({ name, active }: { name: Tab; active: boolean }) {
  const common = {
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: active ? 2.15 : 1.75,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }
  const paths: Record<Tab, ReactNode> = {
    today: <path d="M4 11.2 12 4.5l8 6.7V19a1.5 1.5 0 0 1-1.5 1.5H14.5v-5.5h-5v5.5H5.5A1.5 1.5 0 0 1 4 19v-7.8z" />,
    chores: (
      <>
        <rect x="4" y="4.5" width="16" height="15" rx="3" />
        <path d="m8.2 10.2 1.6 1.6 3.2-3.3M8.2 15.2h7.6" />
      </>
    ),
    meals: (
      <>
        <path d="M6.5 4v6.2a2.5 2.5 0 0 0 5 0V4M9 4v16" />
        <path d="M16 4v16M16 4c2.4.8 3 3.4 3 6.2V12h-3" />
      </>
    ),
    week: (
      <>
        <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
        <path d="M8 3.5v4M16 3.5v4M4 10h16" />
        <circle cx="9" cy="14.5" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="12" cy="14.5" r="0.8" fill="currentColor" stroke="none" />
        <circle cx="15" cy="14.5" r="0.8" fill="currentColor" stroke="none" />
      </>
    ),
    us: (
      <>
        <circle cx="9.2" cy="8.5" r="2.6" />
        <circle cx="16.2" cy="9.8" r="2.1" />
        <path d="M4.2 19c.6-2.9 2.6-4.4 5-4.4s4.4 1.5 5 4.4M14.6 15.1c1.7-.3 3.4.4 4.3 1.9.5.7.7 1.3.9 2" />
      </>
    ),
  }
  return <svg {...common}>{paths[name]}</svg>
}
