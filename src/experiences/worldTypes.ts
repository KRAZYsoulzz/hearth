import type { MealsSubView, NavTab, Tab } from '../types.ts'

export interface WorldProps {
  today: string
  weekStart: string
  selected: string
  tab: Tab
  mealsSubView: MealsSubView
  badge: number
  refreshing: boolean
  focusMessageId: string | null
  recipeIdFromHash: string | null
  onSelectDay: (iso: string) => void
  onShiftWeek: (dir: -1 | 1) => void
  onJumpToday: () => void
  onSelectTab: (tab: NavTab, sub?: MealsSubView) => void
  onOpenOptions: () => void
  onOpenStyle: () => void
  onRefresh: () => void
  onCelebrate: (name: string) => void
  onFocusHandled: () => void
}
