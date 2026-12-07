export type ThemePref = 'light' | 'auto' | 'dark'

const THEME_KEY = 'hearth.theme'

export function getThemePref(): ThemePref {
  try {
    if (typeof localStorage === 'undefined') return 'light'
    const raw = localStorage.getItem(THEME_KEY)
    if (raw === 'dark' || raw === 'auto' || raw === 'light') return raw
  } catch {
    // ignore
  }
  return 'light'
}

export function resolveTheme(pref: ThemePref): 'light' | 'dark' {
  if (pref === 'dark') return 'dark'
  if (pref === 'light') return 'light'
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'light'
}

export function applyTheme(pref: ThemePref): 'light' | 'dark' {
  const resolved = resolveTheme(pref)
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved
    document.documentElement.style.colorScheme = resolved
  }
  return resolved
}

export function setThemePref(pref: ThemePref): 'light' | 'dark' {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(THEME_KEY, pref)
    }
  } catch {
    // ignore
  }
  return applyTheme(pref)
}

export function initTheme(): () => void {
  const applyCurrent = () => applyTheme(getThemePref())
  applyCurrent()
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => {}
  }
  const mq = window.matchMedia('(prefers-color-scheme: dark)')
  const onChange = () => {
    if (getThemePref() === 'auto') applyTheme('auto')
  }
  mq.addEventListener?.('change', onChange)
  return () => mq.removeEventListener?.('change', onChange)
}
