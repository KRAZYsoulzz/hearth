import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const COLORS = ['#e07a4c', '#e2b043', '#2f6f62', '#f4a3c2', '#6a8fce', '#ffb300', '#5e9e86', '#d4656a']

type Particle = {
  x: number
  y: number
  w: number
  h: number
  vx: number
  vy: number
  rotation: number
  vRotation: number
  color: string
  shape: 'rect' | 'circle' | 'star'
  opacity: number
}

export function ConfettiRain({ trigger }: { trigger: number }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (!trigger) return
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const width = window.innerWidth
    const height = window.innerHeight
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)

    const particles: Particle[] = []
    const count = 65

    for (let i = 0; i < count; i++) {
      const isStar = i % 7 === 0
      const isCircle = i % 5 === 0
      particles.push({
        x: Math.random() * width,
        y: -10 - Math.random() * (height * 0.4),
        w: isCircle ? 6 + Math.random() * 4 : 8 + Math.random() * 6,
        h: isCircle ? 6 + Math.random() * 4 : 10 + Math.random() * 6,
        vx: (Math.random() - 0.5) * 2.5,
        vy: 2.8 + Math.random() * 3.5,
        rotation: Math.random() * Math.PI * 2,
        vRotation: (Math.random() - 0.5) * 0.15,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        shape: isStar ? 'star' : isCircle ? 'circle' : 'rect',
        opacity: 1,
      })
    }

    let animationId: number
    const startTime = performance.now()
    const duration = 2800 // 2.8 seconds

    function drawStar(c: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerRadius: number, innerRadius: number) {
      let rot = (Math.PI / 2) * 3
      let x = cx
      let y = cy
      const step = Math.PI / spikes

      c.beginPath()
      c.moveTo(cx, cy - outerRadius)
      for (let i = 0; i < spikes; i++) {
        x = cx + Math.cos(rot) * outerRadius
        y = cy + Math.sin(rot) * outerRadius
        c.lineTo(x, y)
        rot += step

        x = cx + Math.cos(rot) * innerRadius
        y = cy + Math.sin(rot) * innerRadius
        c.lineTo(x, y)
        rot += step
      }
      c.lineTo(cx, cy - outerRadius)
      c.closePath()
      c.fill()
    }

    function render(now: number) {
      const elapsed = now - startTime
      if (elapsed > duration) {
        ctx?.clearRect(0, 0, width, height)
        return
      }

      ctx?.clearRect(0, 0, width, height)

      // Fade out gradually near the end
      const globalAlpha = elapsed > duration - 800 ? (duration - elapsed) / 800 : 1

      for (const p of particles) {
        p.x += p.vx + Math.sin(p.y * 0.03) * 0.8
        p.y += p.vy
        p.rotation += p.vRotation

        ctx!.save()
        ctx!.translate(p.x, p.y)
        ctx!.rotate(p.rotation)
        ctx!.globalAlpha = Math.max(0, globalAlpha * p.opacity)
        ctx!.fillStyle = p.color

        if (p.shape === 'circle') {
          ctx!.beginPath()
          ctx!.arc(0, 0, p.w / 2, 0, Math.PI * 2)
          ctx!.fill()
        } else if (p.shape === 'star') {
          drawStar(ctx!, 0, 0, 5, p.w * 0.9, p.w * 0.45)
        } else {
          ctx!.fillRect(-p.w / 2, -p.h / 2, p.w, p.h)
        }

        ctx!.restore()
      }

      animationId = requestAnimationFrame(render)
    }

    animationId = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animationId)
      ctx?.clearRect(0, 0, width, height)
    }
  }, [trigger])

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
