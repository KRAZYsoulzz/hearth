import { useEffect, useState } from 'react'
import { GlassLayer, GlassStyles, type GlassLayerProps } from './liquid-glass/glass-layer.tsx'
import { GlassLens, type GlassLensProps } from './liquid-glass/glass-lens.tsx'

export type HearthGlassVariant = 'default' | 'sheet' | 'dock' | 'fab' | 'pill' | 'cta'

function readDomGlassState(): { isDark: boolean; isClassic: boolean } {
  if (typeof document === 'undefined') {
    return { isDark: false, isClassic: false }
  }
  const root = document.documentElement
  const exp = root.dataset.experience
  const isClassic = !exp || exp === 'classic'
  const isDark = root.dataset.theme === 'dark'
  return { isDark, isClassic }
}

/**
 * Watches `data-theme` and `data-experience` on `<html>` via MutationObserver.
 * Keeps Liquid Glass tintColor and Classic-only gating synchronized live.
 */
export function useHearthGlassState(): { isDark: boolean; isClassic: boolean } {
  const [state, setState] = useState(readDomGlassState)

  useEffect(() => {
    if (typeof document === 'undefined') return
    const root = document.documentElement
    const sync = () => {
      const next = readDomGlassState()
      setState((prev) => (prev.isDark === next.isDark && prev.isClassic === next.isClassic ? prev : next))
    }
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme', 'data-experience'] })
    return () => observer.disconnect()
  }, [])

  return state
}

export interface HearthGlassLayerProps extends GlassLayerProps {
  variant?: HearthGlassVariant
}

/**
 * Shared WebGL2 Liquid Glass layer wrapper for Classic Hearth.
 * Automatically sets explicit `optics.tintColor` (#ffffff in light, #141826 in dark)
 * so floating sheets and pills stay bright and crisp in light mode.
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

  let defaultMaterial: 'clear' | 'tinted' = 'clear'
  let defaultBlur = 8
  let defaultTint = isDark ? 0.34 : 0.34
  let defaultPull = true
  let defaultSwell = true

  if (variant === 'sheet') {
    defaultMaterial = 'clear'
    defaultBlur = 16
    defaultTint = isDark ? 0.44 : 0.64
    defaultPull = false
    defaultSwell = false
  } else if (variant === 'dock') {
    defaultMaterial = 'clear'
    defaultBlur = 14
    defaultTint = isDark ? 0.38 : 0.54
    defaultPull = false
    defaultSwell = false
  } else if (variant === 'fab' || variant === 'cta') {
    defaultMaterial = 'tinted'
    defaultBlur = 8
    defaultTint = 0.34
    defaultPull = true
    defaultSwell = true
  } else if (variant === 'pill') {
    defaultMaterial = 'clear'
    defaultBlur = 8
    defaultTint = 0.34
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
        borderColor: isDark ? '#ffffff' : '#ffffff',
        borderAlpha: variant === 'sheet' ? (isDark ? 0.16 : 0.65) : (isDark ? 0.2 : 0.6),
        borderWidth: 1,
        saturation: 1.45,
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
