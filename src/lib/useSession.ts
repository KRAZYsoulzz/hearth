import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase.ts'

let cachedSession: Session | null = null
let sessionLoaded = false

/**
 * In-memory cached Supabase auth session hook.
 * Prevents tab-switch auth flicker by serving the cached session synchronously
 * while keeping it updated via `onAuthStateChange`.
 */
export function useSession(): { session: Session | null; loading: boolean } {
  const [session, setSession] = useState<Session | null>(cachedSession)
  const [loading, setLoading] = useState(!sessionLoaded)

  useEffect(() => {
    if (!supabase) {
      sessionLoaded = true
      setLoading(false)
      return
    }
    let alive = true
    if (!sessionLoaded) {
      void supabase.auth.getSession().then(({ data }) => {
        cachedSession = data.session ?? null
        sessionLoaded = true
        if (alive) {
          setSession(cachedSession)
          setLoading(false)
        }
      })
    }
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      cachedSession = next
      sessionLoaded = true
      if (alive) {
        setSession(next)
        setLoading(false)
      }
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [])

  return { session, loading }
}
