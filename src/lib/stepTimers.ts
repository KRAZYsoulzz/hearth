export interface ParsedDuration {
  label: string
  seconds: number
}

const DURATION_RE = /\b(?:(\d+)\s*(?:hr|hrs|hour|hours)\s*(?:(?:and\s*)?(\d+)\s*(?:min|mins|minute|minutes))?|(\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?\s*(hr|hrs|hour|hours|min|mins|minute|minutes|sec|secs|second|seconds))\b/gi

/**
 * Extracts practical cooking durations from a recipe step string.
 * For ranges like "20-25 minutes", uses the lower bound (safer for checking doneness!).
 */
export function extractStepDurations(text: string): ParsedDuration[] {
  if (!text) return []
  const results: ParsedDuration[] = []
  const seen = new Set<number>()
  DURATION_RE.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = DURATION_RE.exec(text)) !== null) {
    let seconds = 0
    if (match[1]) {
      const hrs = Number(match[1])
      const mins = match[2] ? Number(match[2]) : 0
      seconds = hrs * 3600 + mins * 60
    } else if (match[3] && match[5]) {
      const amount = Number(match[3])
      const unit = match[5].toLowerCase()
      if (unit.startsWith('h')) seconds = amount * 3600
      else if (unit.startsWith('m')) seconds = amount * 60
      else seconds = amount
    }
    if (seconds < 10 || seconds > 12 * 3600) continue
    if (seen.has(seconds)) continue
    seen.add(seconds)
    results.push({ label: formatShortDuration(seconds), seconds })
    if (results.length >= 2) break
  }
  return results
}

export function formatShortDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hrs > 0) return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`
  if (mins > 0) return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`
  return `${secs}s`
}

export function formatCountdown(totalSeconds: number): string {
  const s = Math.max(0, Math.ceil(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  if (hrs > 0) return `${hrs}:${pad(mins)}:${pad(secs)}`
  return `${mins}:${pad(secs)}`
}

/** Plays a soft, warm 3-note chime via Web Audio API when a cooking timer finishes. */
export function playTimerChime(): void {
  try {
    if (typeof window === 'undefined') return
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return
    const ctx = new AudioCtx()
    const now = ctx.currentTime
    const notes = [587.33, 739.99, 880] // Warm D5 -> F#5 -> A5 major triad
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, now + idx * 0.14)
      gain.gain.setValueAtTime(0.001, now + idx * 0.14)
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + idx * 0.14)
      osc.stop(now + idx * 0.14 + 0.48)
    })
    window.setTimeout(() => {
      void ctx.close().catch(() => {})
    }, 1200)
  } catch {
    // ignore audio restrictions
  }
}
