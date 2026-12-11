import { BANNER_CONFIG, bannersFor, isBannerEnabled, pickBanner } from '../banner.ts'
import { useHouseholdMediaUrl } from '../lib/useHouseholdMedia.ts'

interface HilltopBannerProps {
  householdId: string | null | undefined
  bannerPhotoPath?: string | null
  householdName?: string
  className?: string
}

export function hasActiveBanner(
  householdId: string | null | undefined,
  bannerPhotoPath?: string | null,
): boolean {
  if (bannerPhotoPath) return true
  if (!isBannerEnabled(householdId)) return false
  return Boolean(pickBanner(bannersFor(householdId)))
}

export function HilltopBanner({ householdId, bannerPhotoPath, householdName, className }: HilltopBannerProps) {
  const customBannerUrl = useHouseholdMediaUrl(bannerPhotoPath)
  const cls = className ? `hilltop-banner ${className}` : 'hilltop-banner'

  if (customBannerUrl) {
    return (
      <div className={cls} data-custom="true">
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
  const sizes = '(max-width: 900px) 100vw, (max-width: 1440px) 72vw, 1080px'

  return (
    <div className={cls}>
      <img
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        width={1800}
        height={764}
        alt={activeEntry.title || 'Hilltop Hearth Banner'}
        style={{ objectPosition: BANNER_CONFIG.objectPosition }}
        loading="eager"
        decoding="async"
      />
    </div>
  )
}
