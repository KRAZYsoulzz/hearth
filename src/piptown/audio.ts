// WebAudio synth for Pip Town - pure procedural sounds, zero external files

class SoundEngine {
  private ctx: AudioContext | null = null
  private enabled: boolean = false

  constructor() {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem('hearth_piptown_sound')
      this.enabled = stored === 'true'
    }
  }

  public isEnabled(): boolean {
    return this.enabled
  }

  public setEnabled(enable: boolean): boolean {
    this.enabled = enable
    if (typeof window !== 'undefined') {
      localStorage.setItem('hearth_piptown_sound', enable ? 'true' : 'false')
    }
    if (enable) {
      this.ensureContext()
      this.playChime(660, 0.08, 'triangle')
    }
    return this.enabled
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled)
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      if (AudioCtx) {
        this.ctx = new AudioCtx()
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume()
    }
    return this.ctx
  }

  public playChime(freq = 523.25, duration = 0.12, type: OscillatorType = 'sine') {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return

    try {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const now = ctx.currentTime

      osc.type = type
      osc.frequency.setValueAtTime(freq, now)
      osc.frequency.exponentialRampToValueAtTime(freq * 1.3, now + duration)

      gain.gain.setValueAtTime(0.12, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + duration)
    } catch {
      // Audio playback failed silently
    }
  }

  public playBotTap() {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return

    try {
      const now = ctx.currentTime
      const osc1 = ctx.createOscillator()
      const osc2 = ctx.createOscillator()
      const gain = ctx.createGain()

      osc1.type = 'triangle'
      osc2.type = 'sine'

      osc1.frequency.setValueAtTime(587.33, now) // D5
      osc1.frequency.setValueAtTime(783.99, now + 0.07) // G5

      osc2.frequency.setValueAtTime(880, now)
      osc2.frequency.setValueAtTime(1174.66, now + 0.07)

      gain.gain.setValueAtTime(0.1, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)

      osc1.connect(gain)
      osc2.connect(gain)
      gain.connect(ctx.destination)

      osc1.start(now)
      osc2.start(now)
      osc1.stop(now + 0.22)
      osc2.stop(now + 0.22)
    } catch {
      // ignore
    }
  }

  public playAskAlert() {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return

    try {
      const now = ctx.currentTime
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'sine'
      osc.frequency.setValueAtTime(440, now)
      osc.frequency.setValueAtTime(659.25, now + 0.08)
      osc.frequency.setValueAtTime(880, now + 0.16)

      gain.gain.setValueAtTime(0.12, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + 0.35)
    } catch {
      // ignore
    }
  }

  public playSpark() {
    if (!this.enabled) return
    const ctx = this.ensureContext()
    if (!ctx) return

    try {
      const now = ctx.currentTime
      // Tiny metallic anvil ting
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()

      osc.type = 'triangle'
      osc.frequency.setValueAtTime(1760, now)
      osc.frequency.exponentialRampToValueAtTime(3520, now + 0.04)

      gain.gain.setValueAtTime(0.05, now)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06)

      osc.connect(gain)
      gain.connect(ctx.destination)

      osc.start(now)
      osc.stop(now + 0.06)
    } catch {
      // ignore
    }
  }
}

export const soundEngine = new SoundEngine()
