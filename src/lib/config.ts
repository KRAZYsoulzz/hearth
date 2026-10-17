const fallbackUrl = 'https://esptevwgjgfvwdxwesgs.supabase.co'
const fallbackKey = 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || fallbackUrl
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || fallbackKey
export const forceLocal = import.meta.env.VITE_HEARTH_LOCAL === '1'
