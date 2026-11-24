import { useEffect, useState } from 'react'
import { cachedHouseholdMediaUrl, householdMediaUrl } from './supabase.ts'

export function useHouseholdMediaUrl(path: string | null | undefined): string | null {
  const sync = cachedHouseholdMediaUrl(path)
  const [resolved, setResolved] = useState<{ path: string; url: string } | null>(null)

  useEffect(() => {
    if (!path || sync) return
    let alive = true
    void householdMediaUrl(path).then((url) => {
      if (alive && url) setResolved({ path, url })
    })
    return () => {
      alive = false
    }
  }, [path, sync])

  if (!path) return null
  if (sync) return sync
  return resolved?.path === path ? resolved.url : null
}
