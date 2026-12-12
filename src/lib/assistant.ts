import { Capacitor } from '@capacitor/core'
import { supabase } from './supabase.ts'
import type { Data, RecipeInput } from './assistantTypes.ts'

const NATIVE_ASSISTANT_URL = 'https://hilltophearth.netlify.app/.netlify/functions/assistant'

function resolveAssistantUrl(): string {
  if (Capacitor.isNativePlatform()) return NATIVE_ASSISTANT_URL
  return '/.netlify/functions/assistant'
}

export type AssistantActionResult = {
  type: string
  id?: string
  title?: string
  count?: number
  items?: string[]
  date?: string
  body?: string
  name?: string
  recipe?: RecipeInput & { planDate?: string | null }
  meal?: { date: string; title: string; notes?: string; dinnerTime?: string | null; recipeTitle?: string }
  reminder?: { body: string; dueAt: string; personName?: string; repeat?: 'none' | 'daily' | 'weekly' }
  honeyDo?: { title: string; notes?: string }
  chore?: { name: string; timesPerWeek?: number; durationMinutes?: number; daysOfWeek?: number[] | null }
}

export type AssistantResponse = {
  ok: boolean
  skipped?: boolean
  reason?: string
  persisted?: boolean
  reply?: string
  replyId?: string
  executedActions?: AssistantActionResult[]
  actions?: AssistantActionResult[]
  createdRecipeIds?: string[]
  memoryUpdate?: string
  error?: string
  code?: string
}

export async function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = String(reader.result ?? '')
      const comma = dataUrl.indexOf(',')
      if (comma === -1) {
        reject(new Error('Could not read photo data.'))
        return
      }
      const header = dataUrl.slice(0, comma)
      const mimeMatch = /^data:([^;]+);base64$/i.exec(header)
      resolve({
        base64: dataUrl.slice(comma + 1),
        mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
      })
    }
    reader.onerror = () => reject(new Error('Could not read photo file.'))
    reader.readAsDataURL(file)
  })
}

export async function askBuiltInAssistant(input: {
  mode: 'local' | 'supabase'
  data: Data
  messageId?: string
  body: string
  authorLabel: string
  photoPath?: string | null
  photoFile?: File | null
}): Promise<AssistantResponse> {
  if (input.data.household.builtInAssistant === false) {
    return { ok: true, skipped: true, reason: 'disabled' }
  }

  let token = ''
  if (input.mode === 'supabase') {
    const { data: sessionData } = await supabase.auth.getSession()
    token = sessionData.session?.access_token ?? ''
    if (!token) {
      return { ok: false, error: 'Sign in to your hearth before messaging the assistant.' }
    }
  }

  let photoBase64: string | undefined
  let photoMimeType: string | undefined
  if (input.photoFile && (!input.photoPath || input.mode === 'local' || input.photoPath.startsWith('data:'))) {
    const encoded = await fileToBase64(input.photoFile)
    photoBase64 = encoded.base64
    photoMimeType = encoded.mimeType
  }

  const payload: Record<string, unknown> = {
    householdId: input.data.household.id,
    messageId: input.messageId,
    body: input.body,
    authorLabel: input.authorLabel,
    photoPath: input.photoPath && !input.photoPath.startsWith('data:') ? input.photoPath : undefined,
    photoBase64,
    photoMimeType,
  }

  if (input.mode === 'local') {
    payload.localContext = {
      household: input.data.household,
      people: input.data.people,
      recipes: input.data.recipes.map((r) => ({ id: r.id, title: r.title, kind: r.kind })),
      meals: input.data.meals.map((m) => ({ id: m.id, date: m.date, title: m.title, recipeId: m.recipeId })),
      groceries: input.data.groceries.filter((g) => !g.done).map((g) => ({ id: g.id, name: g.name })),
      honeyDo: input.data.honeyDoItems.filter((h) => !h.done).map((h) => ({ id: h.id, title: h.title })),
      recentMessages: input.data.messages.slice(-12),
    }
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`

  const res = await fetch(resolveAssistantUrl(), {
    method: 'POST',
    headers,
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(45000),
  })

  const parsed = (await res.json().catch(() => null)) as AssistantResponse | null
  if (!res.ok) {
    return {
      ok: false,
      error: parsed?.error || `Assistant could not reply right now (HTTP ${res.status}).`,
      code: parsed?.code,
    }
  }
  return parsed ?? { ok: false, error: 'Empty response from assistant.' }
}
