import type { PipBot } from './types.ts'

export const HANDLED_STORAGE_KEY = 'hearth.piptown.handled'

/**
 * Creates a unique key for a bot and its ask text.
 * Trims whitespace so trivial spacing differences don't prevent a match.
 */
export function handledKey(botId: string, ask?: string | null): string {
  const cleanId = (botId ?? '').trim()
  const cleanAsk = (ask ?? '').trim()
  return `${cleanId}::${cleanAsk}`
}

/**
 * Returns a new array of bots where any bot matching a handled (botId + ask) pair
 * in handledSet has needsGage set to false. If a bot gets a new ask text,
 * its new key won't be in handledSet, so needsGage remains true (re-shows).
 */
export function applyHandled(bots: PipBot[], handledSet: Set<string>): PipBot[] {
  if (!bots || bots.length === 0) return []
  if (!handledSet || handledSet.size === 0) return bots

  return bots.map((bot) => {
    if (bot.needsGage && handledSet.has(handledKey(bot.id, bot.ask))) {
      return { ...bot, needsGage: false }
    }
    return bot
  })
}

/**
 * Pure helper returning a new Set with the (botId, ask) key added.
 */
export function markHandledInSet(
  handledSet: Set<string>,
  botId: string,
  ask?: string | null
): Set<string> {
  const next = new Set(handledSet)
  next.add(handledKey(botId, ask))
  return next
}

/**
 * Pure helper returning a new Set with the (botId, ask) key removed (rollback).
 */
export function unmarkHandledInSet(
  handledSet: Set<string>,
  botId: string,
  ask?: string | null
): Set<string> {
  const next = new Set(handledSet)
  next.delete(handledKey(botId, ask))
  return next
}

/**
 * Loads the handled set from localStorage under key 'hearth.piptown.handled'.
 */
export function loadHandledSet(): Set<string> {
  if (typeof localStorage === 'undefined') return new Set()
  try {
    const raw = localStorage.getItem(HANDLED_STORAGE_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'))
    }
  } catch {
    // Ignore parse or storage errors
  }
  return new Set()
}

/**
 * Saves the handled set to localStorage under key 'hearth.piptown.handled'.
 */
export function saveHandledSet(set: Set<string>): void {
  if (typeof localStorage === 'undefined') return
  try {
    localStorage.setItem(HANDLED_STORAGE_KEY, JSON.stringify(Array.from(set)))
  } catch {
    // Ignore storage write errors (e.g. quota exceeded)
  }
}
