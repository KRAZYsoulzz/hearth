import type { ReactNode } from 'react'
import type { Tab } from '../types.ts'

const TABS: { id: Tab; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'chores', label: 'Chores' },
  { id: 'meals', label: 'Meals' },
  { id: 'recipes', label: 'Recipes' },
  { id: 'week', label: 'Week' },
  { id: 'inbox', label: 'Inbox' },
  { id: 'family', label: 'Us' },
]

export function TabBar({ tab, badge, onChange }: { tab: Tab; badge: number; onChange: (tab: Tab) => void }) {
  return (
    <nav className="tabs" aria-label="Sections">
      {TABS.map((item) => (
        <button key={item.id} type="button" aria-current={tab === item.id ? 'page' : undefined} onClick={() => onChange(item.id)}>
          <span className="tab-icon">
            <Icon name={item.id} />
            {item.id === 'inbox' && badge > 0 && <em>{badge > 9 ? '9+' : badge}</em>}
          </span>
          {item.label}
        </button>
      ))}
    </nav>
  )
}

function Icon({ name }: { name: Tab }) {
  const common = { viewBox: '0 0 24 24', 'aria-hidden': true, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  const paths: Record<Tab, ReactNode> = {
    today: <path d="M4 11.5 12 4l8 7.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1v-8.5z" />,
    chores: <path d="M5 19c2-6 4-9 7-9s5 3 7 9M8 8l1.2-3M12 7V3M16 8l-1.2-3" />,
    meals: <path d="M6 10c0 4 2.2 6 6 6s6-2 6-6H6zM8 4v4M12 4v4M16 4v4M12 16v4" />,
    recipes: <><path d="M12 4.5c-2-1.2-4.2-1.6-7-1.5v14c2.8-.1 5 .3 7 1.5 2-1.2 4.2-1.6 7-1.5v-14c-2.8-.1-5 .3-7 1.5z" /><path d="M12 4.5v14" /></>,
    week: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
    inbox: <path d="M4 7h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7zM4 7l8 6 8-6" />,
    family: <><circle cx="9" cy="9" r="2.2" /><circle cx="16" cy="10" r="1.8" /><path d="M4.5 18c.6-2.4 2.4-3.6 4.5-3.6S13 15.6 13.6 18M14 14.6c1.4-.3 2.8.2 3.6 1.4.6.9.9 1.6 1 2" /></>,
  }
  return <svg {...common}>{paths[name]}</svg>
}
