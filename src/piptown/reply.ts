import { isPipTownHousehold } from './timeAndGate.ts'
import type { MessageAddressee } from '../types.ts'

/**
 * Format a Pip Town reply message body.
 * Pattern: "@<bot name> (Pip Town reply): <text>"
 * If the bot has an ask, appends "\n— re: <ask>".
 */
export function formatReplyBody(botName: string, text: string, ask?: string | null): string {
  const trimmedText = text.trim()
  const base = `@${botName} (Pip Town reply): ${trimmedText}`
  if (ask && ask.trim()) {
    return `${base}\n— re: ${ask.trim()}`
  }
  return base
}

/**
 * Resolve the message addressee for a Pip Town reply.
 * Uses 'pip' for the Hilltop household (isPipTownHousehold) and 'house_pip' for other households.
 */
export function resolveReplyAddressee(householdId?: string | null): MessageAddressee {
  return isPipTownHousehold(householdId) ? 'pip' : 'house_pip'
}

/**
 * Detects whether a message body was produced by formatReplyBody.
 * Matches the '@Name (Pip Town reply):' pattern.
 */
export function isPipTownReply(text?: string | null): boolean {
  if (!text || typeof text !== 'string') return false
  return /^@[^\n\r]+? \(Pip Town reply\):/.test(text.trim())
}
