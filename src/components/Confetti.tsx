import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const PALETTES = [
  // Warm Hearth terracotta, honey, sage, and celebratory accents
  ['#e07a4c', '#f2b84b', '#3fa668', '#f29cb8', '#6893d6', '#ff9f43', '#56b599', '#e56b6f', '#c792ea', '#ffd166', '#4ecdc4', '#f7ede2'],
  // Citrus & garden celebration variation
  ['#eb8556', '#ffd166', '#4eb87a', '#f7a9c4', '#7aa2f7', '#ffb703', '#6bc4a6', '#e76f51', '#b892ff', '#ffca3a', '#48bfe3', '#fff1d6'],
]

type Shape = 'rect' | 'ribbon' | 'circle' | 'star' | 'sparkle'

type Particle = {
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  gravity: number
  drag: number
  terminalVy: number
  rotation: number
  vRotation: number
  tilt: number
  vTilt: number
  swayPhase: number
  swaySpeed: number
  swayAmp: number
  color: string
  shape: Shape
  opacity: number
  age: number
  life: number
}

function pickShape(index: number): Shape {
  const r = index % 12
  if (r === 0) return 'star'
  if (r === 1 || r === 6) return 'sparkle'
  if (r === 2 || r === 7) return 'circle'
  if (r === 3 || r === 8 || r === 10) return 'ribbon'
  return 'rect'
}

function drawStar(
  c: CanvasRenderingContext2D,
  spikes: number,
  outerRadius: number,
  innerRadius: number,
) {
  let rot = (Math.PI / 2) * 3
  const step = Math.PI / spikes
  c.beginPath()
  c.moveTo(0, -outerRadius)
  for (let i = 0; i < spikes; i++) {
    c.lineTo(Math.cos(rot) * outerRadius, Math.sin(rot) * outerRadius)
    rot += step
    c.lineTo(Math.cos(rot) * innerRadius, Math.sin(rot) * innerRadius)
    rot += step
  }
  c.closePath()
  c.fill()
}

function drawSparkle(c: CanvasRenderingContext2D, r: number) {
  const inner = r * 0.34
  c.beginPath()
  c.moveTo(0, -r)
  c.quadraticCurveTo(inner, -inner, r, 0)
  c.quadraticCurveTo(inner, inner, 0, r)
  c.quadraticCurveTo(-inner, inner, -r, 0)
  c.quadraticCurveTo(-inner, -inner, 0, -r)
  c.closePath()
  c.fill()
}

export function ConfettiRain({ trigger }: { trigger: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const particlesRef = useRef<Particle[]>([])
  const rafRef = useRef<number | null>(null)
  const lastFrameRef = useRef<number>(0)

  useEffect(() => {
    if (!trigger) return
    if (typeof window === 'undefined') return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return

    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const syncCanvasSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = window.innerWidth
      const height = window.innerHeight
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
        canvas.width = Math.round(width * dpr)
        canvas.height = Math.round(height * dpr)
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      return { width, height }
    }

    const { width, height } = syncCanvasSize()
    const palette = PALETTES[trigger % PALETTES.length]
    const burstCount = width < 600 ? 64 : 88

    // Spawn a natural mix of upper-corner celebratory arcs + overhead flutter rain
    for (let i = 0; i < burstCount; i++) {
      const shape = pickShape(i)
      const isCornerArc = i < Math.floor(burstCount * 0.42)
      const fromLeft = i % 2 === 0

      let x: number
      let y: number
      let vx: number
      let vy: number

      if (isCornerArc) {
        x = fromLeft ? width * (0.08 + Math.random() * 0.24) : width * (0.68 + Math.random() * 0.24)
        y = -8 - Math.random() * 40
        const spread = (Math.random() * 140 + 40) * (fromLeft ? 1 : -1)
        vx = spread + (Math.random() - 0.5) * 80
        vy = 90 + Math.random() * 180
      } else {
        x = Math.random() * width
        y = -12 - Math.random() * Math.min(260, height * 0.34)
        vx = (Math.random() - 0.5) * 110
        vy = 70 + Math.random() * 150
      }

      const w =
        shape === 'ribbon'
          ? 5 + Math.random() * 3.5
          : shape === 'circle'
            ? 5.5 + Math.random() * 4
            : shape === 'star' || shape === 'sparkle'
              ? 6.5 + Math.random() * 4.5
              : 7 + Math.random() * 5.5
      const h =
        shape === 'ribbon'
          ? 14 + Math.random() * 8
          : shape === 'rect'
            ? 9 + Math.random() * 5.5
            : w

      particlesRef.current.push({
        x,
        y,
        w,
        h,
        vx,
        vy,
        gravity: 260 + Math.random() * 150,
        drag: 0.982 - Math.random() * 0.012,
        terminalVy: 175 + Math.random() * 125,
        rotation: Math.random() * Math.PI * 2,
        vRotation: (Math.random() - 0.5) * 4.2,
        tilt: Math.random() * Math.PI * 2,
        vTilt: 3.4 + Math.random() * 4.4,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 2.2 + Math.random() * 2.4,
        swayAmp: 22 + Math.random() * 36,
        color: palette[Math.floor(Math.random() * palette.length)],
        shape,
        opacity: 0.92 + Math.random() * 0.08,
        age: 0,
        life: 2.55 + Math.random() * 0.95,
      })
    }

    // Cap total live particles if the user rapidly checks off several tasks at once
    if (particlesRef.current.length > 220) {
      particlesRef.current.splice(0, particlesRef.current.length - 220)
    }

    if (rafRef.current !== null) return

    lastFrameRef.current = performance.now()

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameRef.current) / 1000))
      lastFrameRef.current = now

      const { width: vw, height: vh } = syncCanvasSize()
      ctx.clearRect(0, 0, vw, vh)

      const dragStep = Math.pow(0.985, dt * 60)
      const alive: Particle[] = []

      for (const p of particlesRef.current) {
        p.age += dt
        if (p.age >= p.life || p.y > vh + 40) continue

        // Smooth air resistance + gravity capped gently at terminal fall speed
        p.vx *= Math.pow(p.drag, dt * 60)
        p.vy = Math.min(p.terminalVy, p.vy + p.gravity * dt)
        p.swayPhase += p.swaySpeed * dt

        const flutterDrift = Math.sin(p.swayPhase) * p.swayAmp
        p.x += (p.vx + flutterDrift) * dt
        p.y += p.vy * dt
        p.rotation += p.vRotation * dt * dragStep
        p.tilt += p.vTilt * dt

        // Smooth fade-out over the final 32% of each particle's lifetime
        const lifeFrac = p.age / p.life
        const alpha = lifeFrac > 0.68 ? p.opacity * Math.max(0, (1 - lifeFrac) / 0.32) : p.opacity

        // 3D paper-flip foreshortening for rects & ribbons
        const flipScale = p.shape === 'rect' || p.shape === 'ribbon' ? Math.cos(p.tilt) : 1

        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rotation)
        ctx.scale(1, Math.sign(flipScale || 1) * Math.max(0.16, Math.abs(flipScale)))
        ctx.globalAlpha = alpha
        ctx.fillStyle = p.color

        if (p.shape === 'circle') {
          ctx.beginPath()
          ctx.arc(0, 0, p.w * 0.5, 0, Math.PI * 2)
          ctx.fill()
        } else if (p.shape === 'star') {
          drawStar(ctx, 5, p.w * 0.72, p.w * 0.34)
        } else if (p.shape === 'sparkle') {
          drawSparkle(ctx, p.w * 0.72)
        } else if (p.shape === 'ribbon') {
          ctx.beginPath()
          ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, p.w * 0.45)
          ctx.fill()
        } else {
          ctx.beginPath()
          ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 2)
          ctx.fill()
        }

        ctx.restore()
        alive.push(p)
      }

      particlesRef.current = alive
      if (alive.length > 0) {
        rafRef.current = requestAnimationFrame(render)
      } else {
        rafRef.current = null
        ctx.clearRect(0, 0, vw, vh)
      }
    }

    rafRef.current = requestAnimationFrame(render)
  }, [trigger])

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current)
        rafRef.current = null
      }
      particlesRef.current = []
    }
  }, [])

  if (!trigger || typeof document === 'undefined') return null

  return createPortal(
    <canvas
      ref={canvasRef}
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        pointerEvents: 'none',
        zIndex: 99999,
      }}
      aria-hidden="true"
    />,
    document.body,
  )
}
