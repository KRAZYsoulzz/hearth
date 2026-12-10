import { useSyncExternalStore } from 'react'
import { GlassLayer, GlassStyles, type GlassLayerProps } from './liquid-glass/glass-layer.tsx'
import { GlassLens, type GlassLensProps } from './liquid-glass/glass-lens.tsx'

export type HearthGlassVariant = 'default' | 'sheet' | 'dock' | 'fab' | 'pill' | 'cta'

type DomGlassState = { isDark: boolean; isClassic: boolean }

const SSR_STATE: DomGlassState = { isDark: false, isClassic: false }
let cachedState: DomGlassState = readDomGlassStateRaw()
const listeners = new Set<() => void>()
let sharedObserver: MutationObserver | null = null

function readDomGlassStateRaw(): DomGlassState {
  if (typeof document === 'undefined') return SSR_STATE
  const root = document.documentElement
  const exp = root.dataset.experience
  const isClassic = !exp || exp === 'classic'
  const isDark = root.dataset.theme === 'dark'
  return { isDark, isClassic }
}

function getDomGlassSnapshot(): DomGlassState {
  if (typeof document === 'undefined') return SSR_STATE
  const next = readDomGlassStateRaw()
  if (next.isDark !== cachedState.isDark || next.isClassic !== cachedState.isClassic) {
    cachedState = next
  }
  return cachedState
}

function subscribeDomGlassState(callback: () => void): () => void {
  listeners.add(callback)
  if (typeof document !== 'undefined' && !sharedObserver) {
    sharedObserver = new MutationObserver(() => {
      const next = readDomGlassStateRaw()
      if (next.isDark !== cachedState.isDark || next.isClassic !== cachedState.isClassic) {
        cachedState = next
        listeners.forEach((fn) => fn())
      }
    })
    sharedObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'data-experience'],
    })
  }
  return () => {
    listeners.delete(callback)
    if (listeners.size === 0 && sharedObserver) {
      sharedObserver.disconnect()
      sharedObserver = null
    }
  }
}

/**
 * Watches `data-theme` and `data-experience` on `<html>` via one shared MutationObserver.
 * Keeps Liquid Glass tintColor and Classic-only gating synchronized live with zero overhead.
 */
export function useHearthGlassState(): DomGlassState {
  return useSyncExternalStore(subscribeDomGlassState, getDomGlassSnapshot, () => SSR_STATE)
}

export interface HearthGlassLayerProps extends GlassLayerProps {
  variant?: HearthGlassVariant
}

/**
 * Shared WebGL2 Liquid Glass layer wrapper for Classic Hearth.
 * Uses `material="clear"` (with `mirror: 0`) for the floating nav dock and fast
 * `material="tinted"` (zero DOM-crawl snapshots!) for interactive pills, FABs, and CTAs
 * so menu opens and Light/Dark toggles stay instant at 120Hz on Android.
 * Returns null outside Classic experience or during SSR.
 */
export function HearthGlassLayer({
  variant = 'default',
  material,
  blur,
  tint,
  pull,
  swell,
  optics,
  disabled,
  ...rest
}: HearthGlassLayerProps) {
  const { isDark, isClassic } = useHearthGlassState()
  if (!isClassic || disabled) return null

  const tintColor = isDark ? '#141826' : '#ffffff'

  let defaultMaterial: 'clear' | 'tinted' = 'tinted'
  let defaultBlur = 8
  let defaultTint = 0.46
  let defaultPull = true
  let defaultSwell = true

  if (variant === 'sheet') {
    defaultMaterial = 'clear'
    defaultBlur = 16
    defaultTint = isDark ? 0.56 : 0.74
    defaultPull = false
    defaultSwell = false
  } else if (variant === 'dock') {
    defaultMaterial = 'clear'
    defaultBlur = 14
    defaultTint = isDark ? 0.50 : 0.66
    defaultPull = false
    defaultSwell = false
  } else if (variant === 'fab' || variant === 'cta') {
    defaultMaterial = 'tinted'
    defaultBlur = 8
    defaultTint = 0.46
    defaultPull = true
    defaultSwell = true
  } else if (variant === 'pill') {
    defaultMaterial = 'tinted'
    defaultBlur = 8
    defaultTint = 0.46
    defaultPull = true
    defaultSwell = true
  }

  return (
    <GlassLayer
      material={material ?? defaultMaterial}
      blur={blur ?? defaultBlur}
      tint={tint ?? defaultTint}
      pull={pull ?? defaultPull}
      swell={swell ?? defaultSwell}
      optics={{
        tintColor,
        borderColor: '#ffffff',
        borderAlpha: variant === 'sheet' ? (isDark ? 0.16 : 0.65) : (isDark ? 0.2 : 0.6),
        borderWidth: 1,
        saturation: 1.45,
        mirror: 0,
        ...optics,
      }}
      {...rest}
    />
  )
}

/**
 * Shared sliding Liquid Glass lens for Classic Hearth segmented switchers and nav dock.
 */
export function HearthGlassLens(props: GlassLensProps) {
  const { isClassic } = useHearthGlassState()
  if (!isClassic) return null
  return <GlassLens {...props} />
}

/** Mounts the base Liquid Glass stylesheet once at the app root. */
export function HearthGlassStyles() {
  return <GlassStyles />
}
