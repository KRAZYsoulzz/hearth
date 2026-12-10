/** Gentle Nintendo/cozy-game style marimba chime on quest seal & room entry. Never throws. */
let ctx: AudioContext | null = null

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!ctx) ctx = new Ctor()
  if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
  return ctx
}

export function playSealChime(allDone = false): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const notes = allDone ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880]
    notes.forEach((freq, idx) => {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = 'triangle'
      const t = now + idx * 0.065
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.08, t + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
      osc.connect(gain)
      gain.connect(audio.destination)
      osc.start(t)
      osc.stop(t + 0.36)
    })
  } catch {
    // WebAudio blocked or unsupported — silently ignore
  }
}

export function playSoftTap(): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(420, now)
    osc.frequency.exponentialRampToValueAtTime(560, now + 0.045)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.035, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.08)
  } catch {
    // ignore
  }
}

/** Tactile wooden rubber-stamp thump for The Fridge DONE! seals. */
export function playStampThump(): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(190, now)
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.09)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.14, now + 0.008)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.13)
  } catch {
    // ignore
  }
}

/** Crisp Teenage Engineering mechanical keycap click for Pocket Deck. */
export function playMechClick(): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'square'
    osc.frequency.setValueAtTime(1180, now)
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.025)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.04, now + 0.003)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.035)
  } catch {
    // ignore
  }
}

/** Warm analog hardware synth blip when flipping a Pocket Deck chore rocker ON. */
export function playSynthToggle(on: boolean): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(on ? 520 : 440, now)
    osc.frequency.exponentialRampToValueAtTime(on ? 880 : 280, now + 0.09)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.exponentialRampToValueAtTime(0.06, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13)
    osc.connect(gain)
    gain.connect(audio.destination)
    osc.start(now)
    osc.stop(now + 0.14)
  } catch {
    // ignore
  }
}

/** Crystalline Solo Leveling / modern RPG hologram UI ping. */
export function playSystemPing(): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    ;[880, 1318.5].forEach((freq, idx) => {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = idx === 0 ? 'sine' : 'triangle'
      const t = now + idx * 0.022
      osc.frequency.setValueAtTime(freq, t)
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.06)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(idx === 0 ? 0.045 : 0.025, t + 0.008)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11)
      osc.connect(gain)
      gain.connect(audio.destination)
      osc.start(t)
      osc.stop(t + 0.12)
    })
  } catch {
    // ignore
  }
}

/** Holographic RPG Quest Clear / Level-Up crystalline arpeggio. */
export function playSystemQuestClear(allDone = false): void {
  try {
    const audio = getCtx()
    if (!audio) return
    const now = audio.currentTime
    const notes = allDone
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : [659.25, 987.77, 1318.5]
    notes.forEach((freq, idx) => {
      const osc = audio.createOscillator()
      const gain = audio.createGain()
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine'
      const t = now + idx * (allDone ? 0.055 : 0.045)
      osc.frequency.setValueAtTime(freq, t)
      gain.gain.setValueAtTime(0.0001, t)
      gain.gain.exponentialRampToValueAtTime(0.065, t + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (allDone ? 0.42 : 0.24))
      osc.connect(gain)
      gain.connect(audio.destination)
      osc.start(t)
      osc.stop(t + 0.45)
    })
  } catch {
    // ignore
  }
}
