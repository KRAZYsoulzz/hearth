import { BANNER_CONFIG, bannersFor, isBannerEnabled, pickBanner } from '../banner.ts'
import { useHouseholdMediaUrl } from '../lib/useHouseholdMedia.ts'

interface HilltopBannerProps {
  householdId: string | null | undefined
  bannerPhotoPath?: string | null
  householdName?: string
}

export function HilltopBanner({ householdId, bannerPhotoPath, householdName }: HilltopBannerProps) {
  const customBannerUrl = useHouseholdMediaUrl(bannerPhotoPath)

  if (customBannerUrl) {
    return (
      <div className="hilltop-banner">
        <img
          src={customBannerUrl}
          alt={householdName ? `${householdName} Banner` : 'Household Banner'}
          style={{ objectPosition: BANNER_CONFIG.objectPosition }}
          loading="eager"
          decoding="async"
        />
      </div>
    )
  }

  if (!isBannerEnabled(householdId)) return null

  const activeEntry = pickBanner(bannersFor(householdId))
  if (!activeEntry) return null

  const base = BANNER_CONFIG.imageBasePath.replace(/\/+$/, '')
  const v = BANNER_CONFIG.version ? `?v=${BANNER_CONFIG.version}` : ''
  const src = `${base}/${activeEntry.file}.webp${v}`
  const srcSet = `${base}/${activeEntry.file}-900.webp${v} 900w, ${base}/${activeEntry.file}.webp${v} 1800w`
  const sizes = '(max-width: 900px) 100vw, 900px'

  return (
    <div className="hilltop-banner">
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        alt={activeEntry.title || 'Hilltop Hearth Banner'}
        style={{ objectPosition: BANNER_CONFIG.objectPosition }}
        loading="eager"
        decoding="async"
      />
    </div>
  )
}
