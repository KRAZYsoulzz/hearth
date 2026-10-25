import rawManifest from './banner/manifest.json'

export interface BannerConfig {
  householdId: string
  imageBasePath: string
  version: string
  objectPosition: string
}

export const BANNER_CONFIG: BannerConfig = {
  householdId: 'f81ab9b2-0de0-4451-afc1-ce767859de41',
  imageBasePath: '/banner',
  version: '20261025',
  objectPosition: 'center 40%',
}

export const BANNER_HOUSEHOLD_ID = BANNER_CONFIG.householdId
export const BANNER_IMAGE_BASE = BANNER_CONFIG.imageBasePath
export const BANNER_VERSION = BANNER_CONFIG.version
export const BANNER_OBJECT_POSITION = BANNER_CONFIG.objectPosition

export interface BannerEntry {
  start: string
  end: string
  file: string
  title: string
}

/** Banner sets keyed by household_id. Households with no key show no banner. */
export const BANNER_SETS: Record<string, BannerEntry[]> = rawManifest as Record<string, BannerEntry[]>

/** Hilltop's weekly set (kept for tests/back-compat). */
export const BANNER_MANIFEST: BannerEntry[] = BANNER_SETS[BANNER_CONFIG.householdId] ?? []

export function bannersFor(householdId: string | null | undefined): BannerEntry[] {
  if (!householdId) return []
  return BANNER_SETS[householdId] ?? []
}

export function isBannerEnabled(householdId: string | null | undefined): boolean {
  return bannersFor(householdId).length > 0
}

export function getChicagoDateISO(now: Date | string | number = new Date()): string {
  const d = now instanceof Date ? now : new Date(now)
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d)
  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  const day = parts.find((p) => p.type === 'day')?.value
  return `${year}-${month}-${day}`
}

export function pickBanner(
  manifest: BannerEntry[],
  now: Date | string | number = new Date()
): BannerEntry | null {
  if (!manifest || manifest.length === 0) return null
  const sorted = [...manifest].sort((a, b) => a.start.localeCompare(b.start))
  const today = getChicagoDateISO(now)

  const match = sorted.find((entry) => today >= entry.start && today <= entry.end)
  if (match) return match

  if (today < sorted[0].start) return sorted[0]
  if (today > sorted[sorted.length - 1].end) return sorted[sorted.length - 1]

  return sorted[sorted.length - 1]
}
