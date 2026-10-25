import { useEffect, useRef, useState, type PointerEvent } from 'react'
import type { PipBot } from './types.ts'
import {
  WORLD_W,
  WORLD_H,
  GROUND_Y,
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
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(true)
  const lastSparkTimeRef = useRef(0)

  // Drag & momentum tracking state
  const isDraggingRef = useRef(false)
  const dragStartXRef = useRef(0)
  const dragStartScrollLeftRef = useRef(0)
  const lastPointerXRef = useRef(0)
  const lastPointerTimeRef = useRef(0)
  const velocityRef = useRef(0)
  const momentumRafRef = useRef<number | null>(null)

  // Auto-scroll on initial load to show Town Hall (x:20-118) + Gage's house (x:330-435)
  useEffect(() => {
    const updateScrollBounds = () => {
      if (containerRef.current) {
        const { scrollLeft, scrollWidth, clientWidth } = containerRef.current
        setCanScrollLeft(scrollLeft > 15)
        setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 15)
      }
    }

    if (containerRef.current) {
      // Start scrolled at x = 0 (or slight margin 10px) to show Town Hall on left and Gage's cottage on right on phones
      containerRef.current.scrollLeft = 10
      updateScrollBounds()
    }
  }, [])

  const handleContainerScroll = () => {
    if (containerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = containerRef.current
      setCanScrollLeft(scrollLeft > 15)
      setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 15)
    }
  }

  const scrollByDelta = (delta: number) => {
    if (containerRef.current) {
      containerRef.current.scrollBy({ left: delta, behavior: 'smooth' })
    }
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    // DPR-aware dimensions for crisp pixel rendering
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

        // Clouds
        for (const c of state.clouds) {
          c.x += c.speed * dt * 26
          if (c.x > WORLD_W + 50) c.x = -c.w - 20
        }

        // Birds
        state.birdX += dt * 36
        if (state.birdX > WORLD_W + 100) {
          state.birdX = -80
          state.birdY = 40 + Math.random() * 35
        }

        // Clip Pip Walking Cycle along village path
        state.clipPipX += state.clipPipDir * dt * 24
        if (state.clipPipX > 510) {
          state.clipPipDir = -1
        } else if (state.clipPipX < 330) {
          state.clipPipDir = 1
        }

        // Cat
        state.catTimer += dt
        if (state.catState === 'walk') {
          state.catX += state.catDir * dt * 20
          if (state.catX > 1010) {
            state.catDir = -1
            state.catState = 'sit'
            state.catTimer = 0
          } else if (state.catX < 130) {
            state.catDir = 1
            state.catState = 'sit'
            state.catTimer = 0
          } else if (state.catTimer > 7 && Math.random() < 0.05) {
            state.catState = 'sit'
            state.catTimer = 0
          }
        } else if (state.catTimer > 3.5) {
          state.catState = 'walk'
          state.catTimer = 0
        }

        // Chimney Smoke
        if (Math.random() < 0.22) {
          state.smokeParticles.push({
            x: 142 + Math.random() * 4,
            y: 115,
            r: 2.8,
            vy: -18,
            vx: 4,
            alpha: 0.85,
          })
          state.smokeParticles.push({
            x: 400 + Math.random() * 4,
            y: 108,
            r: 3.0,
            vy: -17,
            vx: 5,
            alpha: 0.85,
          })
          state.smokeParticles.push({
            x: 628 + Math.random() * 4,
            y: 118,
            r: 2.8,
            vy: -17,
            vx: 4,
            alpha: 0.8,
          })
        }
        for (let i = state.smokeParticles.length - 1; i >= 0; i--) {
          const p = state.smokeParticles[i]
          p.y += p.vy * dt
          p.x += p.vx * dt
          p.r += dt * 3.5
          p.alpha -= dt * 0.45
          if (p.alpha <= 0) state.smokeParticles.splice(i, 1)
        }

        // Forge Sparks
        if (currentTimestamp - lastSparkTimeRef.current > 1350) {
          lastSparkTimeRef.current = currentTimestamp
          for (let s = 0; s < 8; s++) {
            const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.8
            const spd = 45 + Math.random() * 55
            state.sparks.push({
              x: 196,
              y: 250,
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
          sp.vy += 125 * dt
          if (sp.life >= sp.maxLife) state.sparks.splice(i, 1)
        }

        // Golf Ball
        state.golfBallTimer += dt
        if (state.golfBallTimer > 2.4) {
          state.golfBallX += dt * 30
          if (state.golfBallX > 1088) {
            state.golfBallX = 1048
            state.golfBallTimer = 0
          }
        }

        // Speech Bubbles Rotation (every 4.5 seconds)
        state.speechTimer -= dt
        if (state.speechTimer <= 0) {
          state.speechTimer = 4.5
          if (bots.length > 0) {
            state.speechBotIndex = (state.speechBotIndex + 1) % bots.length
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

      // Cat & particles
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

  // Swipe / Drag Momentum Logic
  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (momentumRafRef.current) {
      cancelAnimationFrame(momentumRafRef.current)
      momentumRafRef.current = null
    }

    isDraggingRef.current = true
    dragStartXRef.current = e.clientX
    dragStartScrollLeftRef.current = containerRef.current?.scrollLeft || 0
    lastPointerXRef.current = e.clientX
    lastPointerTimeRef.current = performance.now()
    velocityRef.current = 0

    // Also check for hit click
    const canvas = canvasRef.current
    if (!canvas) return
    const rectBounds = canvas.getBoundingClientRect()
    const scaleX = WORLD_W / rectBounds.width
    const scaleY = WORLD_H / rectBounds.height
    const clickX = (e.clientX - rectBounds.left) * scaleX
    const clickY = (e.clientY - rectBounds.top) * scaleY

    const hit = findHitBot(clickX, clickY, bots, animStateRef.current)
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
    if (isDraggingRef.current && containerRef.current) {
      const dx = e.clientX - dragStartXRef.current
      containerRef.current.scrollLeft = dragStartScrollLeftRef.current - dx

      const now = performance.now()
      const dt = Math.max(1, now - lastPointerTimeRef.current)
      const moveDx = e.clientX - lastPointerXRef.current
      velocityRef.current = moveDx / dt
      lastPointerXRef.current = e.clientX
      lastPointerTimeRef.current = now
    }

    const canvas = canvasRef.current
    if (!canvas) return
    const rectBounds = canvas.getBoundingClientRect()
    const scaleX = WORLD_W / rectBounds.width
    const scaleY = WORLD_H / rectBounds.height
    const mx = (e.clientX - rectBounds.left) * scaleX
    const my = (e.clientY - rectBounds.top) * scaleY

    const hit = findHitBot(mx, my, bots, animStateRef.current)
    if (hit) {
      setHoveredBot(hit.bot.id)
      canvas.style.cursor = 'pointer'
    } else {
      setHoveredBot(null)
      canvas.style.cursor = isDraggingRef.current ? 'grabbing' : 'default'
    }
  }

  const handlePointerUp = () => {
    if (!isDraggingRef.current) return
    isDraggingRef.current = false

    // Apply inertia decay momentum
    let v = velocityRef.current * 14
    if (Math.abs(v) > 0.5 && containerRef.current) {
      const momentumStep = () => {
        if (!containerRef.current || Math.abs(v) < 0.2) return
        containerRef.current.scrollLeft -= v
        v *= 0.94
        momentumRafRef.current = requestAnimationFrame(momentumStep)
      }
      momentumRafRef.current = requestAnimationFrame(momentumStep)
    }
  }

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      {/* Viewport container with horizontal panning & momentum */}
      <div
        ref={containerRef}
        className="piptown-viewport"
        onScroll={handleContainerScroll}
        style={{
          width: '100%',
          overflowX: 'auto',
          overflowY: 'hidden',
          WebkitOverflowScrolling: 'touch',
          touchAction: 'pan-x pan-y',
          background: '#161a22',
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
            touchAction: 'pan-x pan-y',
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>

      {/* Left Edge Hint (pulsing arrow & gradient affordance) */}
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByDelta(-220)}
          aria-label="Scroll left to town hall"
          style={{
            position: 'absolute',
            left: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '32px',
            height: '32px',
            borderRadius: '999px',
            background: 'rgba(30, 25, 22, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.35)',
            color: '#ffffff',
            display: 'grid',
            placeItems: 'center',
            fontSize: '14px',
            fontWeight: 800,
            cursor: 'pointer',
            zIndex: 4,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          }}
        >
          ‹
        </button>
      )}

      {/* Right Edge Hint (pulsing arrow & gradient affordance) */}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByDelta(220)}
          aria-label="Scroll right to town square"
          style={{
            position: 'absolute',
            right: '8px',
            top: '50%',
            transform: 'translateY(-50%)',
            width: '32px',
            height: '32px',
            borderRadius: '999px',
            background: 'rgba(30, 25, 22, 0.78)',
            border: '1px solid rgba(255, 255, 255, 0.35)',
            color: '#ffffff',
            display: 'grid',
            placeItems: 'center',
            fontSize: '14px',
            fontWeight: 800,
            cursor: 'pointer',
            zIndex: 4,
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)',
          }}
        >
          ›
        </button>
      )}
    </div>
  )
}

/**
 * Maps each bot to their coordinates and draws them on canvas.
 * Handles label placement without collision, fits inside canvas,
 * and renders Gage's front door signs with gentle bounce.
 */
function renderBotsOnCanvas(
  ctx: CanvasRenderingContext2D,
  bots: PipBot[],
  state: TownAnimState,
  selectedBotId?: string | null
) {
  // Base placement coordinates (ground level at GROUND_Y)
  const baseY = GROUND_Y - 26
  const botPositions: Record<string, { x: number; y: number }> = {
    code_pip: { x: 196, y: baseY },
    publish_pip: { x: 274, y: baseY },
    pip: { x: 58, y: baseY },
    chef_pip: { x: 610, y: baseY },
    house_pip: { x: 978, y: baseY },
    clip_pip: { x: Math.round(state.clipPipX), y: GROUND_Y + 12 }, // roving on cobblestone path
    visuals_pip: { x: 512, y: baseY },
    script_pip: { x: 468, y: baseY },
    drop_ship_pip: { x: 890, y: baseY },
    penny: { x: 790, y: baseY },
    putts_pip: { x: 1040, y: baseY },
    spark: { x: 700, y: baseY },
  }

  // Record label rectangles to prevent overlaps
  const placedLabels: { x: number; y: number; w: number; h: number }[] = []

  // 1. Draw bots at their primary work stations
  bots.forEach((bot, idx) => {
    const pos = botPositions[bot.id] || { x: 100 + (idx % 10) * 80, y: baseY }
    const showSpeech = idx === state.speechBotIndex

    drawBot(ctx, pos.x, pos.y, bot, state, false, showSpeech)

    // Highlight indicator if selected
    if (selectedBotId === bot.id) {
      drawSelectionBubble(ctx, pos.x + 14, pos.y - 12)
    }

    // Name Label with Collision Prevention
    drawBotNameLabel(ctx, pos.x + 14, pos.y - 2, bot, placedLabels)
  })

  // 2. Front Door Porch for bots with needsGage=true
  // Stands at Gage's front door holding a sign with wide spacing (48px)
  const needsGageBots = bots.filter((b) => b.needsGage)
  let doorX = 345
  for (const bot of needsGageBots) {
    drawBot(ctx, doorX, baseY - 8, bot, state, true, false)
    if (selectedBotId === bot.id) {
      drawSelectionBubble(ctx, doorX + 14, baseY - 20)
    }
    drawBotNameLabel(ctx, doorX + 14, baseY - 10, bot, placedLabels)
    doorX += 48
  }
}

/**
 * Draws a non-overlapping name label pill above character
 */
function drawBotNameLabel(
  ctx: CanvasRenderingContext2D,
  targetX: number,
  targetY: number,
  bot: PipBot,
  placedLabels: { x: number; y: number; w: number; h: number }[]
) {
  ctx.save()
  ctx.font = '700 7px sans-serif'
  const textWidth = ctx.measureText(bot.name).width
  const tagW = Math.ceil(textWidth + 10)
  const tagH = 11

  let lx = targetX
  let ly = targetY

  // Ensure inside canvas bounds
  if (lx - tagW / 2 < 6) lx = 6 + tagW / 2
  if (lx + tagW / 2 > WORLD_W - 6) lx = WORLD_W - 6 - tagW / 2

  // Check collision with already placed labels
  for (const prev of placedLabels) {
    const overlapX = Math.abs(lx - prev.x) < (tagW + prev.w) / 2 + 2
    const overlapY = Math.abs(ly - prev.y) < tagH + 2
    if (overlapX && overlapY) {
      // Stagger vertically higher to avoid overlap
      ly = prev.y - 13
    }
  }

  placedLabels.push({ x: lx, y: ly, w: tagW, h: tagH })

  // Draw label pill
  ctx.fillStyle = 'rgba(28, 23, 20, 0.82)'
  ctx.fillRect(Math.round(lx - tagW / 2), Math.round(ly - tagH), tagW, tagH)

  ctx.fillStyle = bot.needsGage ? '#ffeaa7' : '#ffffff'
  ctx.textAlign = 'center'
  ctx.fillText(bot.name, Math.round(lx), Math.round(ly - 2))
  ctx.restore()
}

/**
 * Draws a cute pixel chevron bubble indicator above selected bot
 */
function drawSelectionBubble(ctx: CanvasRenderingContext2D, x: number, y: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = '#ff4757'
  ctx.beginPath()
  ctx.moveTo(-6, -8)
  ctx.lineTo(6, -8)
  ctx.lineTo(0, 0)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/**
 * Hit tester for bot clicks and front door signs on canvas
 */
function findHitBot(
  mx: number,
  my: number,
  bots: PipBot[],
  state: TownAnimState
): { bot: PipBot; isAsk: boolean } | null {
  const baseY = GROUND_Y - 26

  // 1. Check Gage's Front Door Porch (needsGage sign holders)
  const needsGageBots = bots.filter((b) => b.needsGage)
  let doorX = 345
  for (const bot of needsGageBots) {
    if (mx >= doorX - 24 && mx <= doorX + 36 && my >= baseY - 32 && my <= baseY + 36) {
      return { bot, isAsk: true }
    }
    doorX += 48
  }

  // 2. Check Gage's Front Door Sign itself (tappable to open pending asks)
  const gX = 330
  if (mx >= gX + 12 && mx <= gX + 64 && my >= 170 && my <= 200) {
    if (needsGageBots.length > 0) {
      return { bot: needsGageBots[0], isAsk: true }
    }
    const pip = bots.find((b) => b.id === 'pip') || bots[0]
    if (pip) return { bot: pip, isAsk: false }
  }

  // 3. Check base positions
  const botPositions: Record<string, { x: number; y: number }> = {
    code_pip: { x: 196, y: baseY },
    publish_pip: { x: 274, y: baseY },
    pip: { x: 58, y: baseY },
    chef_pip: { x: 610, y: baseY },
    house_pip: { x: 978, y: baseY },
    clip_pip: { x: Math.round(state.clipPipX), y: GROUND_Y + 12 },
    visuals_pip: { x: 512, y: baseY },
    script_pip: { x: 468, y: baseY },
    drop_ship_pip: { x: 890, y: baseY },
    penny: { x: 790, y: baseY },
    putts_pip: { x: 1040, y: baseY },
    spark: { x: 700, y: baseY },
  }

  for (let idx = 0; idx < bots.length; idx++) {
    const bot = bots[idx]
    const pos = botPositions[bot.id] || { x: 100 + (idx % 10) * 80, y: baseY }
    if (mx >= pos.x - 6 && mx <= pos.x + 34 && my >= pos.y - 12 && my <= pos.y + 40) {
      return { bot, isAsk: bot.needsGage }
    }
  }

  return null
}
