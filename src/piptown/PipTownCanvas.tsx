import { useEffect, useRef, useState, type PointerEvent, type MouseEvent } from 'react'
import type { PipBot } from './types.ts'
import {
  WORLD_W,
  WORLD_H,
  createInitialAnimState,
  drawEnvironment,
  drawBuildings,
  drawBot,
  drawCat,
  drawParticles,
  type TownAnimState,
} from './pixelRenderer.ts'
import { getChicagoTimeDetails, type ChicagoTimeDetails } from './timeAndGate.ts'
import { soundEngine } from './audio.ts'

interface PipTownCanvasProps {
  bots: PipBot[]
  onSelectBot: (bot: PipBot, isAsk: boolean) => void
  selectedBotId?: string | null
}

export function PipTownCanvas({ bots, onSelectBot, selectedBotId }: PipTownCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const animStateRef = useRef<TownAnimState>(createInitialAnimState())
  const [hoveredBot, setHoveredBot] = useState<string | null>(null)
  const lastSparkTimeRef = useRef(0)

  // Auto-scroll on initial load to center town center (around Gage's door / forge)
  useEffect(() => {
    if (containerRef.current) {
      const scrollMax = containerRef.current.scrollWidth - containerRef.current.clientWidth
      if (scrollMax > 0) {
        // Center around Gage's cottage (~ x = 380)
        containerRef.current.scrollLeft = Math.min(scrollMax, 180)
      }
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // Setup DPR-aware dimensions
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    canvas.width = Math.round(WORLD_W * dpr)
    canvas.height = Math.round(WORLD_H * dpr)
    canvas.style.width = `${WORLD_W}px`
    canvas.style.height = `${WORLD_H}px`

    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    animStateRef.current.reducedMotion = mediaQuery.matches

    const onMotionChange = (e: MediaQueryListEvent) => {
      animStateRef.current.reducedMotion = e.matches
    }
    mediaQuery.addEventListener('change', onMotionChange)

    let animationFrameId: number
    let lastTimestamp = performance.now()

    const renderLoop = (currentTimestamp: number) => {
      const dt = Math.min((currentTimestamp - lastTimestamp) / 1000, 0.1)
      lastTimestamp = currentTimestamp

      const state = animStateRef.current
      if (!state.reducedMotion) {
        state.time += dt

        // Update clouds
        for (const c of state.clouds) {
          c.x += c.speed * dt * 30
          if (c.x > WORLD_W + 50) c.x = -c.w - 20
        }

        // Update birds
        state.birdX += dt * 38
        if (state.birdX > WORLD_W + 100) {
          state.birdX = -80
          state.birdY = 40 + Math.random() * 40
        }

        // Update Cat
        state.catTimer += dt
        if (state.catState === 'walk') {
          state.catX += state.catDir * dt * 22
          if (state.catX > 1020) {
            state.catDir = -1
            state.catState = 'sit'
            state.catTimer = 0
          } else if (state.catX < 120) {
            state.catDir = 1
            state.catState = 'sit'
            state.catTimer = 0
          } else if (state.catTimer > 7 && Math.random() < 0.05) {
            state.catState = 'sit'
            state.catTimer = 0
          }
        } else if (state.catTimer > 3) {
          state.catState = 'walk'
          state.catTimer = 0
        }

        // Update Chimney Smoke
        if (Math.random() < 0.2) {
          // Forge chimney
          state.smokeParticles.push({ x: 144 + Math.random() * 4, y: 120, r: 2.5, vy: -18, vx: 4, alpha: 0.8 })
          // Gage house chimney
          state.smokeParticles.push({ x: 406 + Math.random() * 4, y: 115, r: 2.8, vy: -16, vx: 5, alpha: 0.85 })
          // Kitchen chimney
          state.smokeParticles.push({ x: 628 + Math.random() * 4, y: 125, r: 2.6, vy: -17, vx: 4, alpha: 0.8 })
        }
        for (let i = state.smokeParticles.length - 1; i >= 0; i--) {
          const p = state.smokeParticles[i]
          p.y += p.vy * dt
          p.x += p.vx * dt
          p.r += dt * 3.5
          p.alpha -= dt * 0.4
          if (p.alpha <= 0) state.smokeParticles.splice(i, 1)
        }

        // Update Forge Sparks
        if (currentTimestamp - lastSparkTimeRef.current > 1400) {
          lastSparkTimeRef.current = currentTimestamp
          for (let s = 0; s < 8; s++) {
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.8
            const spd = 40 + Math.random() * 50
            state.sparks.push({
              x: 182,
              y: 258,
              vx: Math.cos(angle) * spd,
              vy: Math.sin(angle) * spd,
              life: 0,
              maxLife: 0.35 + Math.random() * 0.25,
              color: s % 2 === 0 ? '#ffeaa7' : '#ff7675',
            })
          }
          if (soundEngine.isEnabled()) {
            soundEngine.playSpark()
          }
        }
        for (let i = state.sparks.length - 1; i >= 0; i--) {
          const sp = state.sparks[i]
          sp.life += dt
          sp.x += sp.vx * dt
          sp.y += sp.vy * dt
          sp.vy += 120 * dt // gravity
          if (sp.life >= sp.maxLife) state.sparks.splice(i, 1)
        }

        // Update Golf Ball
        state.golfBallTimer += dt
        if (state.golfBallTimer > 2.5) {
          state.golfBallX += dt * 32
          if (state.golfBallX > 1088) {
            state.golfBallX = 1048
            state.golfBallTimer = 0
          }
        }
      }

      // Time info in Chicago
      const timeInfo: ChicagoTimeDetails = getChicagoTimeDetails()

      // Render world
      ctx.save()
      ctx.scale(dpr, dpr)
      ctx.imageSmoothingEnabled = false

      // Clear & Draw Layers
      ctx.clearRect(0, 0, WORLD_W, WORLD_H)
      drawEnvironment(ctx, timeInfo, state)
      drawBuildings(ctx, timeInfo, bots, state)

      // Draw all bots at their assigned locations
      renderBotsOnCanvas(ctx, bots, state, selectedBotId)

      // Draw cat & particles
      drawCat(ctx, state)
      drawParticles(ctx, timeInfo, state)

      ctx.restore()

      animationFrameId = requestAnimationFrame(renderLoop)
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        cancelAnimationFrame(animationFrameId)
      } else {
        lastTimestamp = performance.now()
        animationFrameId = requestAnimationFrame(renderLoop)
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    animationFrameId = requestAnimationFrame(renderLoop)

    return () => {
      cancelAnimationFrame(animationFrameId)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      mediaQuery.removeEventListener('change', onMotionChange)
    }
  }, [bots, selectedBotId])

  // Hit test bots when tapped
  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement> | MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scaleX = WORLD_W / rect.width
    const scaleY = WORLD_H / rect.height
    const clickX = (e.clientX - rect.left) * scaleX
    const clickY = (e.clientY - rect.top) * scaleY

    const hit = findHitBot(clickX, clickY, bots)
    if (hit) {
      if (hit.isAsk) {
        soundEngine.playAskAlert()
      } else {
        soundEngine.playBotTap()
      }
      onSelectBot(hit.bot, hit.isAsk)
    }
  }

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const scaleX = WORLD_W / rect.width
    const scaleY = WORLD_H / rect.height
    const mx = (e.clientX - rect.left) * scaleX
    const my = (e.clientY - rect.top) * scaleY

    const hit = findHitBot(mx, my, bots)
    if (hit) {
      setHoveredBot(hit.bot.id)
      canvas.style.cursor = 'pointer'
    } else {
      setHoveredBot(null)
      canvas.style.cursor = 'default'
    }
  }

  return (
    <div
      ref={containerRef}
      className="piptown-viewport"
      style={{
        width: '100%',
        overflowX: 'auto',
        overflowY: 'hidden',
        WebkitOverflowScrolling: 'touch',
        touchAction: 'pan-x pan-y',
        background: '#1a1f26',
        borderRadius: '16px',
        border: '1px solid var(--line)',
        boxShadow: '0 8px 24px rgba(0, 0, 0, 0.12)',
        position: 'relative',
      }}
    >
      <canvas
        ref={canvasRef}
        className="piptown-canvas"
        style={{
          display: 'block',
          imageRendering: 'pixelated',
          cursor: hoveredBot ? 'pointer' : 'default',
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
      />
    </div>
  )
}

/**
 * Maps each bot to their coordinates and draws them on canvas.
 * If needsGage === true, they also stand at Gage's front door holding a sign.
 */
function renderBotsOnCanvas(
  ctx: CanvasRenderingContext2D,
  bots: PipBot[],
  state: TownAnimState,
  selectedBotId?: string | null
) {
  // Base placement coordinates
  const botPositions: Record<string, { x: number; y: number }> = {
    code_pip: { x: 182, y: 248 },
    publish_pip: { x: 262, y: 248 },
    pip: { x: 56, y: 248 },
    chef_pip: { x: 592, y: 248 },
    house_pip: { x: 968, y: 248 },
    clip_pip: { x: 388, y: 280 }, // roving path
    visuals_pip: { x: 504, y: 248 },
    script_pip: { x: 464, y: 248 },
    drop_ship_pip: { x: 882, y: 248 },
    penny: { x: 782, y: 248 },
    putts_pip: { x: 1044, y: 248 },
    spark: { x: 692, y: 248 },
  }

  // 1. Draw bots at their primary work stations
  for (const bot of bots) {
    const pos = botPositions[bot.id] || { x: 100, y: 248 }
    drawBot(ctx, pos.x, pos.y, bot, state, false)

    // Highlight indicator if selected
    if (selectedBotId === bot.id) {
      drawSelectionBubble(ctx, pos.x + 8, pos.y - 14)
    }
  }

  // 2. Front Door Porch for bots with needsGage=true
  // Stands at Gage's front door holding a sign
  const needsGageBots = bots.filter((b) => b.needsGage)
  let doorX = 350
  for (const bot of needsGageBots) {
    drawBot(ctx, doorX, 238, bot, state, true)
    if (selectedBotId === bot.id) {
      drawSelectionBubble(ctx, doorX + 8, 222)
    }
    doorX += 26
  }
}

/**
 * Draws a cute pixel bubble indicator above a selected bot
 */
function drawSelectionBubble(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#ff7675'
  // Down chevron
  ctx.beginPath()
  ctx.moveTo(-5, -6)
  ctx.lineTo(5, -6)
  ctx.lineTo(0, 0)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/**
 * Hit tester for bot clicks on canvas
 */
function findHitBot(
  mx: number,
  my: number,
  bots: PipBot[]
): { bot: PipBot; isAsk: boolean } | null {
  // Check Gage's front door porch first (needsGage bots holding signs)
  const needsGageBots = bots.filter((b) => b.needsGage)
  let doorX = 350
  for (const bot of needsGageBots) {
    // Hit box for bot and sign
    if (mx >= doorX - 16 && mx <= doorX + 22 && my >= 215 && my <= 265) {
      return { bot, isAsk: true }
    }
    doorX += 26
  }

  // Check base positions
  const botPositions: Record<string, { x: number; y: number }> = {
    code_pip: { x: 182, y: 248 },
    publish_pip: { x: 262, y: 248 },
    pip: { x: 56, y: 248 },
    chef_pip: { x: 592, y: 248 },
    house_pip: { x: 968, y: 248 },
    clip_pip: { x: 388, y: 280 },
    visuals_pip: { x: 504, y: 248 },
    script_pip: { x: 464, y: 248 },
    drop_ship_pip: { x: 882, y: 248 },
    penny: { x: 782, y: 248 },
    putts_pip: { x: 1044, y: 248 },
    spark: { x: 692, y: 248 },
  }

  for (const bot of bots) {
    const pos = botPositions[bot.id]
    if (pos) {
      if (mx >= pos.x - 6 && mx <= pos.x + 24 && my >= pos.y - 12 && my <= pos.y + 26) {
        return { bot, isAsk: bot.needsGage }
      }
    }
  }

  return null
}
