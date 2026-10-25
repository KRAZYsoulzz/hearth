import type { PipBot } from './types.ts'
import type { ChicagoTimeDetails } from './timeAndGate.ts'

export const WORLD_W = 1120
export const WORLD_H = 380
export const GROUND_Y = 252

// Helper pixel rect
export function rect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string
) {
  ctx.fillStyle = fill
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

export interface TownAnimState {
  time: number
  reducedMotion: boolean
  catX: number
  catDir: 1 | -1
  catState: 'walk' | 'sit' | 'tail'
  catTimer: number
  birdX: number
  birdY: number
  clouds: { x: number; y: number; speed: number; w: number }[]
  smokeParticles: { x: number; y: number; r: number; vy: number; vx: number; alpha: number }[]
  sparks: { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string }[]
  fireflies: { x: number; y: number; phase: number; speed: number }[]
  fountainDrops: { x: number; y: number; vx: number; vy: number; life: number }[]
  golfBallX: number
  golfBallDir: 1 | -1
  golfBallTimer: number
  clipPipX: number
  clipPipDir: 1 | -1
  speechTimer: number
  speechBotIndex: number
}

export function createInitialAnimState(): TownAnimState {
  return {
    time: 0,
    reducedMotion: false,
    catX: 430,
    catDir: 1,
    catState: 'walk',
    catTimer: 0,
    birdX: -60,
    birdY: 50,
    clouds: [
      { x: 30, y: 20, speed: 0.14, w: 75 },
      { x: 280, y: 38, speed: 0.10, w: 90 },
      { x: 620, y: 18, speed: 0.16, w: 80 },
      { x: 920, y: 35, speed: 0.12, w: 95 },
    ],
    smokeParticles: [],
    sparks: [],
    fireflies: Array.from({ length: 14 }, (_, i) => ({
      x: 60 + i * 75,
      y: 200 + (i % 5) * 22,
      phase: i * 0.7,
      speed: 1.2 + (i % 3) * 0.4,
    })),
    fountainDrops: [],
    golfBallX: 1048,
    golfBallDir: 1,
    golfBallTimer: 0,
    clipPipX: 370,
    clipPipDir: 1,
    speechTimer: 2.0,
    speechBotIndex: 0,
  }
}

/**
 * Draws the sky, sun/moon, stars, drifting clouds, birds,
 * parallax background hills with pine & oak trees, and cobblestone street.
 */
export function drawEnvironment(
  ctx: CanvasRenderingContext2D,
  timeInfo: ChicagoTimeDetails,
  state: TownAnimState
) {
  // 1. Sky Gradient
  const grad = ctx.createLinearGradient(0, 0, 0, GROUND_Y)
  grad.addColorStop(0, timeInfo.skyGradient[0])
  grad.addColorStop(1, timeInfo.skyGradient[1])
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, WORLD_W, GROUND_Y)

  // 2. Stars at night/dawn/dusk
  if (timeInfo.starsOpacity > 0.05) {
    ctx.save()
    for (let i = 0; i < 50; i++) {
      const sx = (i * 47 + 23) % WORLD_W
      const sy = (i * 29 + 17) % (GROUND_Y - 95)
      const twinkle = Math.sin(state.time * 2.5 + i * 1.3) * 0.4 + 0.6
      ctx.fillStyle = i % 7 === 0 ? '#ffe082' : i % 5 === 0 ? '#b3e5fc' : '#ffffff'
      ctx.globalAlpha = timeInfo.starsOpacity * twinkle
      ctx.fillRect(sx, sy, 2, 2)
    }
    ctx.restore()
  }

  // 3. Sun or Moon
  if (timeInfo.isNight) {
    // Glowing Moon with craters and soft halo
    const mx = 980
    const my = 44
    ctx.save()
    // Outer halo
    ctx.fillStyle = 'rgba(255, 250, 220, 0.12)'
    ctx.beginPath()
    ctx.arc(mx, my, 26, 0, Math.PI * 2)
    ctx.fill()
    // Inner halo
    ctx.fillStyle = 'rgba(255, 250, 220, 0.22)'
    ctx.beginPath()
    ctx.arc(mx, my, 18, 0, Math.PI * 2)
    ctx.fill()
    // Moon disc
    ctx.fillStyle = '#fff9db'
    ctx.beginPath()
    ctx.arc(mx, my, 14, 0, Math.PI * 2)
    ctx.fill()
    // Soft crater details
    ctx.fillStyle = '#e8dfb8'
    ctx.fillRect(mx - 6, my - 4, 3, 3)
    ctx.fillRect(mx + 2, my - 7, 4, 3)
    ctx.fillRect(mx - 2, my + 3, 5, 4)
    // Night sky crescent cut
    ctx.fillStyle = timeInfo.skyGradient[0]
    ctx.beginPath()
    ctx.arc(mx + 7, my - 2, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  } else {
    // Sun with radiant corona rays
    const progress = Math.max(0, Math.min(1, (timeInfo.decimalHour - 6) / 13))
    const sunX = Math.round(progress * (WORLD_W - 140) + 70)
    const sunY = 48 - Math.sin(progress * Math.PI) * 22
    ctx.save()
    // Pulsing outer corona
    const pulse = state.reducedMotion ? 0 : Math.sin(state.time * 2) * 3
    ctx.fillStyle =
      timeInfo.period === 'dawn' || timeInfo.period === 'dusk'
        ? 'rgba(255, 150, 50, 0.20)'
        : 'rgba(255, 225, 100, 0.24)'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 30 + pulse, 0, Math.PI * 2)
    ctx.fill()

    // Middle glow
    ctx.fillStyle =
      timeInfo.period === 'dawn' || timeInfo.period === 'dusk'
        ? 'rgba(255, 175, 75, 0.35)'
        : 'rgba(255, 235, 130, 0.45)'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 20, 0, Math.PI * 2)
    ctx.fill()

    // Core
    ctx.fillStyle =
      timeInfo.period === 'dawn' || timeInfo.period === 'dusk' ? '#ff9f43' : '#fed330'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 13, 0, Math.PI * 2)
    ctx.fill()

    // Sunbeams (cardinal)
    ctx.fillStyle = 'rgba(255, 235, 130, 0.4)'
    for (let r = 0; r < 8; r++) {
      const angle = (r * Math.PI) / 4 + (state.reducedMotion ? 0 : state.time * 0.15)
      const rx1 = sunX + Math.cos(angle) * 16
      const ry1 = sunY + Math.sin(angle) * 16
      const rx2 = sunX + Math.cos(angle) * 26
      const ry2 = sunY + Math.sin(angle) * 26
      ctx.fillRect(Math.round((rx1 + rx2) / 2) - 1, Math.round((ry1 + ry2) / 2) - 1, 3, 3)
    }
    ctx.restore()
  }

  // 4. Drifting Clouds
  ctx.save()
  for (const cloud of state.clouds) {
    const cx = Math.round(cloud.x)
    const cy = Math.round(cloud.y)
    const cloudColor = timeInfo.isNight
      ? 'rgba(35, 48, 70, 0.70)'
      : timeInfo.period === 'dusk'
        ? 'rgba(255, 205, 175, 0.85)'
        : 'rgba(255, 255, 255, 0.90)'
    ctx.fillStyle = cloudColor
    ctx.fillRect(cx + 8, cy, cloud.w - 16, 12)
    ctx.fillRect(cx, cy + 5, cloud.w, 14)
    ctx.fillRect(cx + 14, cy - 6, cloud.w - 28, 12)
    // Cloud highlight
    if (!timeInfo.isNight) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.5)'
      ctx.fillRect(cx + 12, cy - 4, cloud.w - 32, 4)
    }
  }
  ctx.restore()

  // 5. Parallax Background Hills & Ridge
  const farHillColor = timeInfo.isNight
    ? '#131e2f'
    : timeInfo.period === 'dusk'
      ? '#4d405d'
      : '#94c29c'
  ctx.fillStyle = farHillColor
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y)
  for (let x = 0; x <= WORLD_W; x += 35) {
    const y = 168 + Math.sin(x * 0.005 + 0.3) * 26 + Math.cos(x * 0.011) * 16
    ctx.lineTo(x, y)
  }
  ctx.lineTo(WORLD_W, GROUND_Y)
  ctx.closePath()
  ctx.fill()

  // Midground Hills with Pine Trees and Oak Trees
  const midHillColor = timeInfo.isNight
    ? '#18273b'
    : timeInfo.period === 'dusk'
      ? '#645468'
      : '#6eae78'
  ctx.fillStyle = midHillColor
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y)
  for (let x = 0; x <= WORLD_W; x += 25) {
    const y = 195 + Math.sin(x * 0.008 + 1.1) * 20 + Math.cos(x * 0.018) * 12
    ctx.lineTo(x, y)
  }
  ctx.lineTo(WORLD_W, GROUND_Y)
  ctx.closePath()
  ctx.fill()

  // Background Trees along hill crests
  const treeTrunkColor = timeInfo.isNight ? '#101720' : '#4a3224'
  const pineGreen = timeInfo.isNight ? '#14251e' : '#2d6a4f'
  const pineGreenLight = timeInfo.isNight ? '#1b3228' : '#40916c'
  const oakGreen = timeInfo.isNight ? '#192b21' : '#52b788'

  // Clusters of pine trees peaking behind buildings
  const treeClusters = [
    { x: 10, y: 175, type: 'pine', h: 36 },
    { x: 118, y: 182, type: 'oak', h: 32 },
    { x: 220, y: 178, type: 'pine', h: 38 },
    { x: 325, y: 184, type: 'pine', h: 34 },
    { x: 440, y: 176, type: 'oak', h: 35 },
    { x: 550, y: 180, type: 'pine', h: 38 },
    { x: 650, y: 184, type: 'pine', h: 32 },
    { x: 742, y: 178, type: 'oak', h: 34 },
    { x: 840, y: 182, type: 'pine', h: 36 },
    { x: 935, y: 176, type: 'oak', h: 36 },
    { x: 1025, y: 174, type: 'pine', h: 42 },
    { x: 1100, y: 172, type: 'pine', h: 40 },
  ]

  for (const t of treeClusters) {
    rect(ctx, t.x + 4, t.y + t.h - 12, 4, 12, treeTrunkColor)
    if (t.type === 'pine') {
      // 3 tiered pine needles
      for (let layer = 0; layer < 3; layer++) {
        const ly = t.y + layer * 9
        const lw = 22 - layer * 5
        rect(ctx, t.x + 6 - lw / 2, ly, lw, 9, pineGreen)
        rect(ctx, t.x + 6 - lw / 2 + 2, ly + 2, lw - 4, 3, pineGreenLight)
      }
    } else {
      // Fluffy rounded oak canopy
      ctx.fillStyle = oakGreen
      ctx.beginPath()
      ctx.arc(t.x + 6, t.y + 10, 14, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(t.x + 14, t.y + 12, 11, 0, Math.PI * 2)
      ctx.fill()
      ctx.beginPath()
      ctx.arc(t.x - 2, t.y + 12, 11, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // 6. Flying Birds by day
  if (!timeInfo.isNight && timeInfo.period !== 'dusk') {
    const bx = Math.round(state.birdX)
    const by = Math.round(state.birdY)
    const flap = Math.sin(state.time * 8) > 0 ? 2 : -2
    ctx.fillStyle = '#3d2e26'
    for (let b = 0; b < 3; b++) {
      const ox = bx + b * 16
      const oy = by + b * 6 + Math.sin(state.time * 2 + b) * 3
      ctx.fillRect(ox, oy, 2, 2)
      ctx.fillRect(ox - 3, oy + flap, 3, 2)
      ctx.fillRect(ox + 2, oy + flap, 3, 2)
    }
  }

  // 7. Ground / Rich Cobblestone Street & Lower Half
  const groundBase = timeInfo.isNight ? '#161d26' : '#527347'
  rect(ctx, 0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y, groundBase)

  // Raised stone foundation shelf along all buildings
  const shelfColor = timeInfo.isNight ? '#222934' : '#887460'
  rect(ctx, 0, GROUND_Y - 2, WORLD_W, 6, shelfColor)

  // Cobblestone Main Street (from y = GROUND_Y + 14 to WORLD_H - 10)
  const streetTop = GROUND_Y + 12
  const streetH = WORLD_H - streetTop - 8
  const stoneLight = timeInfo.isNight ? '#2a313d' : '#dec4a2'
  const stoneMid = timeInfo.isNight ? '#212833' : '#cbb08d'
  const stoneDark = timeInfo.isNight ? '#171c24' : '#b29574'
  const mortarColor = timeInfo.isNight ? '#11161d' : '#8d7256'

  // Street base fill
  rect(ctx, 0, streetTop, WORLD_W, streetH, mortarColor)

  // Cobblestone stone pattern with realistic texture & highlights
  for (let y = streetTop + 2; y < streetTop + streetH - 4; y += 11) {
    const row = Math.floor((y - streetTop) / 11)
    const rowOffset = (row % 2) * 10
    for (let x = -10; x < WORLD_W + 10; x += 20) {
      const sx = x + rowOffset
      const sw = 18
      const sh = 9
      const stoneVariant = (Math.abs(sx * 3 + y * 7)) % 3
      const fill = stoneVariant === 0 ? stoneLight : stoneVariant === 1 ? stoneMid : stoneDark

      rect(ctx, sx, y, sw, sh, fill)
      // Top stone highlight
      if (!timeInfo.isNight) {
        rect(ctx, sx + 1, y, sw - 2, 1, 'rgba(255, 255, 255, 0.45)')
      }
      // Bottom stone shadow
      rect(ctx, sx + 1, y + sh - 1, sw - 2, 1, 'rgba(0, 0, 0, 0.22)')
    }
  }

  // Stone curbs along top and bottom of street
  const curbColor = timeInfo.isNight ? '#323c4a' : '#735a46'
  const curbHighlight = timeInfo.isNight ? '#404c5e' : '#a3846b'
  rect(ctx, 0, streetTop - 2, WORLD_W, 3, curbColor)
  rect(ctx, 0, streetTop - 2, WORLD_W, 1, curbHighlight)
  rect(ctx, 0, streetTop + streetH - 1, WORLD_W, 3, curbColor)
  rect(ctx, 0, streetTop + streetH - 1, WORLD_W, 1, curbHighlight)

  // Swaying grass & flowers along roadside borders
  const grassColor = timeInfo.isNight ? '#1d2a23' : '#689d5d'
  const sway = state.reducedMotion ? 0 : Math.sin(state.time * 4) * 2
  for (let x = 6; x < WORLD_W; x += 18) {
    // Upper curb tufts
    rect(ctx, x, GROUND_Y + 5, 3, 5, grassColor)
    rect(ctx, x + sway, GROUND_Y + 3, 2, 4, grassColor)
    // Lower curb tufts
    rect(ctx, x + 8, WORLD_H - 7, 3, 5, grassColor)
    rect(ctx, x + 8 + sway, WORLD_H - 9, 2, 4, grassColor)

    // Colorful roadside blooming flowers
    if (x % 36 === 0) {
      const flowerHue =
        x % 108 === 0 ? '#ff7675' : x % 72 === 0 ? '#fed330' : '#a55eea'
      rect(ctx, x + 1, GROUND_Y + 1, 4, 4, flowerHue)
      rect(ctx, x + 2, GROUND_Y + 2, 2, 2, '#ffffff')
    }
    if ((x + 14) % 48 === 0) {
      rect(ctx, x + 9, WORLD_H - 11, 4, 4, '#fd9644')
      rect(ctx, x + 10, WORLD_H - 10, 2, 2, '#fff')
    }
  }

  // Ornamental flower planters and park benches along the street
  drawBenchesAndPlanters(ctx, timeInfo)
}

/**
 * Draws cozy park benches and flower planters in town
 */
function drawBenchesAndPlanters(ctx: CanvasRenderingContext2D, timeInfo: ChicagoTimeDetails) {
  const benchPositions = [105, 515, 815]
  for (const bx of benchPositions) {
    const by = GROUND_Y + 16
    // Cast iron frame / legs
    rect(ctx, bx + 2, by + 4, 2, 10, '#2d3436')
    rect(ctx, bx + 20, by + 4, 2, 10, '#2d3436')
    // Slats
    rect(ctx, bx, by + 4, 24, 3, '#8b572a')
    rect(ctx, bx, by + 8, 24, 3, '#a06535')
    rect(ctx, bx, by - 2, 24, 3, '#8b572a')
  }

  // Large terracotta flower planter boxes
  const planterPositions = [195, 310, 435, 650, 930]
  for (const px of planterPositions) {
    const py = GROUND_Y + 14
    rect(ctx, px, py, 18, 10, '#b33927')
    rect(ctx, px - 1, py, 20, 3, '#d64d36')
    rect(ctx, px + 2, py - 4, 14, 5, timeInfo.isNight ? '#1e2d24' : '#27ae60')
    // Blooms
    rect(ctx, px + 3, py - 6, 3, 3, '#ff9ff3')
    rect(ctx, px + 8, py - 7, 3, 3, '#feca57')
    rect(ctx, px + 13, py - 6, 3, 3, '#48dbfb')
  }
}

/**
 * Draws lit or unlit window
 */
function drawWindow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  isLit: boolean,
  isNight: boolean
) {
  rect(ctx, x - 1, y - 1, w + 2, h + 2, '#3c2a22')
  if (isLit) {
    // Warm incandescent glowing window
    rect(ctx, x, y, w, h, '#ffe682')
    rect(ctx, x + 1, y + 1, w - 2, h - 2, '#fff4b8')
    // Window mullions
    rect(ctx, x + Math.floor(w / 2), y, 1, h, '#9c7042')
    rect(ctx, x, y + Math.floor(h / 2), w, 1, '#9c7042')
    if (isNight) {
      ctx.fillStyle = 'rgba(255, 230, 130, 0.22)'
      ctx.fillRect(x - 4, y - 4, w + 8, h + 8)
    }
  } else if (isNight) {
    rect(ctx, x, y, w, h, '#17202e')
    rect(ctx, x + Math.floor(w / 2), y, 1, h, '#0f1621')
    rect(ctx, x, y + Math.floor(h / 2), w, 1, '#0f1621')
  } else {
    // Soft blue sky reflection
    rect(ctx, x, y, w, h, '#a8d7eb')
    rect(ctx, x + 1, y + 1, 3, h - 2, '#d6effa')
    rect(ctx, x + Math.floor(w / 2), y, 1, h, '#5c4637')
    rect(ctx, x, y + Math.floor(h / 2), w, 1, '#5c4637')
  }
}

/**
 * Draws chimney
 */
function drawChimney(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  rect(ctx, x, y, w, h, '#7c5847')
  rect(ctx, x - 2, y, w + 4, 4, '#573d30')
  rect(ctx, x + 1, y + 4, w - 2, 2, '#926a56')
}

/**
 * Draws all the village buildings + Town Square Fountain + Putting Green + Pond
 */
export function drawBuildings(
  ctx: CanvasRenderingContext2D,
  timeInfo: ChicagoTimeDetails,
  bots: PipBot[],
  state: TownAnimState
) {
  const isNight = timeInfo.isNight
  const overnightMap = new Map(bots.map((b) => [b.place, b.overnight]))

  // -------------------------------------------------------------
  // 1. TOWN HALL (x = 20 to 118) - Pip
  // -------------------------------------------------------------
  const thX = 20
  // Steps
  rect(ctx, thX - 4, GROUND_Y - 4, 102, 18, '#828d99')
  rect(ctx, thX, GROUND_Y - 10, 94, 6, '#9ba7b4')
  // Main facade
  rect(ctx, thX + 4, 130, 86, GROUND_Y - 130, '#dbe2e9')
  // Classical columns
  const colX = [thX + 8, thX + 28, thX + 60, thX + 80]
  for (const cx of colX) {
    rect(ctx, cx, 150, 7, GROUND_Y - 160, '#f1f4f8')
    rect(ctx, cx - 1, 147, 9, 3, '#c2cbd5')
    rect(ctx, cx - 1, GROUND_Y - 13, 9, 3, '#c2cbd5')
  }
  // Pediment / triangular roof
  ctx.fillStyle = '#b0bec5'
  ctx.beginPath()
  ctx.moveTo(thX + 2, 130)
  ctx.lineTo(thX + 47, 90)
  ctx.lineTo(thX + 92, 130)
  ctx.closePath()
  ctx.fill()
  // Clock tower
  rect(ctx, thX + 35, 62, 24, 30, '#cfd8dc')
  rect(ctx, thX + 32, 58, 30, 4, '#90a4ae')
  // Gold cupola roof
  ctx.fillStyle = '#fbc531'
  ctx.beginPath()
  ctx.moveTo(thX + 33, 58)
  ctx.lineTo(thX + 47, 40)
  ctx.lineTo(thX + 61, 58)
  ctx.closePath()
  ctx.fill()
  // Clock face
  rect(ctx, thX + 41, 68, 12, 12, '#ffffff')
  rect(ctx, thX + 46, 70, 2, 5, '#2f3542')
  rect(ctx, thX + 46, 74, 4, 2, '#2f3542')
  // Grand entrance door
  rect(ctx, thX + 40, 190, 14, 52, '#3c271b')
  rect(ctx, thX + 40, 184, 14, 8, '#fbc531')
  // Windows
  const thLit = isNight ? Boolean(overnightMap.get('town_hall')) : false
  drawWindow(ctx, thX + 16, 170, 10, 16, thLit, isNight)
  drawWindow(ctx, thX + 68, 170, 10, 16, thLit, isNight)

  // SIGN: Fitted perfectly to prevent "TOWN HAL" clipping!
  rect(ctx, thX + 20, 152, 54, 12, '#1b3a4b')
  rect(ctx, thX + 21, 153, 52, 10, '#2e5b70')
  ctx.fillStyle = '#ffeaa7'
  ctx.font = '700 8px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('TOWN HALL', thX + 47, 161)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 2. THE FORGE (x = 130 to 220) - Code Pip
  // -------------------------------------------------------------
  const fX = 130
  drawChimney(ctx, fX + 12, 115, 12, 45)
  // Stone masonry
  rect(ctx, fX, 150, 90, GROUND_Y - 150, '#57606f')
  rect(ctx, fX + 4, 154, 82, GROUND_Y - 158, '#747d8c')
  // Timber roof
  ctx.fillStyle = '#4b4b4b'
  ctx.beginPath()
  ctx.moveTo(fX - 4, 150)
  ctx.lineTo(fX + 45, 120)
  ctx.lineTo(fX + 94, 150)
  ctx.closePath()
  ctx.fill()
  // Glowing forge fire archway
  rect(ctx, fX + 28, 195, 34, 47, '#2f3542')
  const glow = state.reducedMotion ? 0.8 : 0.7 + Math.sin(state.time * 8) * 0.3
  ctx.fillStyle = `rgba(255, 121, 63, ${glow})`
  ctx.fillRect(fX + 32, 212, 26, 30)
  ctx.fillStyle = '#fed330'
  ctx.fillRect(fX + 36, 222, 18, 20)
  // Anvil outside
  rect(ctx, fX + 54, GROUND_Y - 14, 14, 14, '#2f3542')
  rect(ctx, fX + 50, GROUND_Y - 14, 22, 4, '#57606f')
  // Sign
  rect(ctx, fX + 26, 170, 38, 11, '#3d3d3d')
  ctx.fillStyle = '#fed330'
  ctx.font = '700 7px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('FORGE', fX + 45, 178)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 3. TOWN SQUARE FOUNTAIN (x = 225 to 275)
  // -------------------------------------------------------------
  drawTownSquareFountain(ctx, 250, GROUND_Y + 36, state, timeInfo)

  // -------------------------------------------------------------
  // 4. POST OFFICE (x = 230 to 318) - Publish Pip
  // -------------------------------------------------------------
  const poX = 230
  // Red brick body
  rect(ctx, poX, 150, 88, GROUND_Y - 150, '#c0392b')
  rect(ctx, poX + 4, 154, 80, GROUND_Y - 158, '#d63031')
  // Slate roof
  ctx.fillStyle = '#2c3e50'
  ctx.beginPath()
  ctx.moveTo(poX - 4, 150)
  ctx.lineTo(poX + 44, 124)
  ctx.lineTo(poX + 92, 150)
  ctx.closePath()
  ctx.fill()
  // Windows & Door
  const poLit = isNight ? Boolean(overnightMap.get('post_office')) : false
  drawWindow(ctx, poX + 12, 170, 14, 18, poLit, isNight)
  rect(ctx, poX + 54, 188, 16, 54, '#795548')
  // Mail slot
  rect(ctx, poX + 58, 214, 8, 3, '#fed330')
  // Charming blue postal collection box out front
  rect(ctx, poX + 76, GROUND_Y - 20, 10, 20, '#0984e3')
  rect(ctx, poX + 75, GROUND_Y - 22, 12, 4, '#74b9ff')
  rect(ctx, poX + 78, GROUND_Y - 17, 6, 2, '#dfe6e9')
  // Sign
  rect(ctx, poX + 18, 152, 54, 11, '#0984e3')
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 7px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('POST OFFICE', poX + 45, 160)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 5. GAGE'S COTTAGE & FRONT DOOR (x = 330 to 435)
  // -------------------------------------------------------------
  const gX = 330
  drawChimney(ctx, gX + 66, 108, 14, 46)
  // Cream clapboard body
  rect(ctx, gX, 152, 105, GROUND_Y - 152, '#f8eed9')
  rect(ctx, gX + 4, 156, 97, GROUND_Y - 160, '#fffaeb')
  // Sage green gabled roof
  ctx.fillStyle = '#4a6b57'
  ctx.beginPath()
  ctx.moveTo(gX - 6, 152)
  ctx.lineTo(gX + 52, 115)
  ctx.lineTo(gX + 111, 152)
  ctx.closePath()
  ctx.fill()
  // Flower boxes under windows
  drawWindow(ctx, gX + 65, 172, 16, 20, isNight, isNight)
  rect(ctx, gX + 63, 194, 20, 5, '#b86b43')
  rect(ctx, gX + 65, 192, 16, 3, '#ff7675')

  // Front Porch & Door
  rect(ctx, gX + 14, GROUND_Y - 8, 48, 8, '#795548') // porch floor
  rect(ctx, gX + 18, 192, 40, 52, '#f8eed9')
  // Front Door
  rect(ctx, gX + 24, 196, 26, 48, '#6c3e2e')
  rect(ctx, gX + 44, 218, 3, 3, '#fed330') // knob
  // Porch lantern
  rect(ctx, gX + 16, 202, 4, 6, '#fed330')
  if (timeInfo.lampPostsOn) {
    ctx.fillStyle = 'rgba(254, 211, 48, 0.45)'
    ctx.fillRect(gX + 12, 198, 12, 14)
  }

  // GAGE'S FRONT DOOR SIGN - Gently bouncing and glowing so it is obviously tappable!
  const doorBounce = state.reducedMotion ? 0 : Math.sin(state.time * 4) * 2.5
  const signY = 176 + doorBounce
  ctx.save()
  // Pulsing glow halo
  const haloPulse = state.reducedMotion ? 0.3 : 0.35 + Math.sin(state.time * 5) * 0.2
  ctx.fillStyle = `rgba(255, 165, 2, ${haloPulse})`
  ctx.fillRect(gX + 13, signY - 3, 50, 18)
  // Golden border & cream signboard
  rect(ctx, gX + 15, signY - 1, 46, 14, '#e67e22')
  rect(ctx, gX + 16, signY, 44, 12, '#fff9e6')
  // Sparkle stars
  ctx.fillStyle = '#f39c12'
  ctx.fillText('✨', gX + 17, signY + 9)
  ctx.fillText('✨', gX + 50, signY + 9)
  // Text
  ctx.fillStyle = '#b33927'
  ctx.font = '800 6.5px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText("GAGE'S DOOR", gX + 38, signY + 9)
  ctx.textAlign = 'start'
  ctx.restore()

  // -------------------------------------------------------------
  // 6. PRODUCTION STUDIO (x = 450 to 545) - Script & Visuals
  // -------------------------------------------------------------
  const sX = 450
  rect(ctx, sX, 148, 95, GROUND_Y - 148, '#706fd3')
  rect(ctx, sX + 4, 152, 87, GROUND_Y - 156, '#8854d0')
  // Slanted glass skylight roof
  ctx.fillStyle = '#341f97'
  ctx.beginPath()
  ctx.moveTo(sX - 4, 148)
  ctx.lineTo(sX + 48, 120)
  ctx.lineTo(sX + 99, 148)
  ctx.closePath()
  ctx.fill()
  drawWindow(ctx, sX + 14, 168, 20, 26, isNight, isNight)
  drawWindow(ctx, sX + 62, 168, 20, 26, isNight, isNight)
  rect(ctx, sX + 40, 204, 16, 38, '#2c2c54')
  // Sign
  rect(ctx, sX + 30, 150, 36, 11, '#341f97')
  ctx.fillStyle = '#f1f2f6'
  ctx.font = '700 7px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('STUDIO', sX + 48, 158)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 7. CHEF PIP'S KITCHEN & BISTRO (x = 560 to 655) - Chef Pip
  // -------------------------------------------------------------
  const kX = 560
  drawChimney(ctx, kX + 68, 118, 12, 42)
  rect(ctx, kX, 156, 95, GROUND_Y - 156, '#f7f1e3')
  rect(ctx, kX + 4, 160, 87, GROUND_Y - 164, '#ffffff')
  // Striped bistro awning (red & white)
  for (let a = 0; a < 8; a++) {
    rect(ctx, kX - 2 + a * 12, 156, 12, 14, a % 2 === 0 ? '#ff5252' : '#ffffff')
  }
  // Kitchen door & warm bakery window
  drawWindow(ctx, kX + 12, 178, 26, 24, true, isNight)
  rect(ctx, kX + 54, 192, 18, 50, '#33d9b2')
  // Blackboard menu sign outside
  rect(ctx, kX + 76, GROUND_Y - 32, 22, 32, '#2c3437')
  rect(ctx, kX + 78, GROUND_Y - 30, 18, 28, '#1e272e')
  ctx.fillStyle = '#feca57'
  ctx.font = '700 4.5px sans-serif'
  ctx.fillText("TONIGHT'S", kX + 80, GROUND_Y - 22)
  ctx.fillText('DINNER', kX + 81, GROUND_Y - 16)
  ctx.fillStyle = '#ffffff'
  ctx.fillText('Dinner TBD', kX + 79, GROUND_Y - 8)

  // -------------------------------------------------------------
  // 8. LIGHTBULB WORKSHOP (x = 670 to 745) - Spark
  // -------------------------------------------------------------
  const lX = 670
  rect(ctx, lX, 158, 75, GROUND_Y - 158, '#f5cd79')
  rect(ctx, lX + 4, 162, 67, GROUND_Y - 166, '#f7d794')
  // Metal dome roof
  ctx.fillStyle = '#e77f67'
  ctx.beginPath()
  ctx.arc(lX + 37, 158, 38, Math.PI, 0)
  ctx.fill()
  // GIANT GLOWING LIGHTBULB atop the roof!
  const bulbGlow = state.reducedMotion ? 0.8 : 0.75 + Math.sin(state.time * 6) * 0.25
  ctx.save()
  ctx.fillStyle = `rgba(254, 211, 48, ${bulbGlow * 0.4})`
  ctx.beginPath()
  ctx.arc(lX + 37, 114, 18, 0, Math.PI * 2)
  ctx.fill()
  rect(ctx, lX + 33, 118, 8, 6, '#b2bec3') // socket
  ctx.fillStyle = '#fed330'
  ctx.beginPath()
  ctx.arc(lX + 37, 112, 10, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  // Sign
  rect(ctx, lX + 16, 168, 42, 11, '#e15f41')
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 7px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('IDEAS LAB', lX + 37, 176)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 9. THE BANK (x = 760 to 840) - Penny
  // -------------------------------------------------------------
  const bX = 760
  // Marble pillars
  rect(ctx, bX - 2, GROUND_Y - 6, 84, 16, '#95a5a6')
  rect(ctx, bX, 152, 80, GROUND_Y - 152, '#ecf0f1')
  const bankCols = [bX + 4, bX + 24, bX + 50, bX + 70]
  for (const bc of bankCols) {
    rect(ctx, bc, 168, 6, GROUND_Y - 174, '#bdc3c7')
  }
  // Pediment with gold coin emblem
  ctx.fillStyle = '#7f8c8d'
  ctx.beginPath()
  ctx.moveTo(bX - 4, 152)
  ctx.lineTo(bX + 40, 126)
  ctx.lineTo(bX + 84, 152)
  ctx.closePath()
  ctx.fill()
  // Gold crest $
  rect(ctx, bX + 32, 134, 16, 14, '#f1c40f')
  ctx.fillStyle = '#d35400'
  ctx.font = '800 11px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('$', bX + 40, 145)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 10. WAREHOUSE & DEPOT (x = 855 to 940) - Drop Ship Pip
  // -------------------------------------------------------------
  const wX = 855
  rect(ctx, wX, 154, 85, GROUND_Y - 154, '#e58e26')
  rect(ctx, wX + 4, 158, 77, GROUND_Y - 162, '#fa983a')
  // Corrugated roof
  ctx.fillStyle = '#4a69bd'
  ctx.beginPath()
  ctx.moveTo(wX - 4, 154)
  ctx.lineTo(wX + 42, 130)
  ctx.lineTo(wX + 89, 154)
  ctx.closePath()
  ctx.fill()
  // Large rolling garage door & loading bay
  rect(ctx, wX + 16, 184, 46, 58, '#b8e994')
  for (let g = 0; g < 7; g++) {
    rect(ctx, wX + 16, 186 + g * 8, 46, 2, '#78e08f')
  }
  // Pallets with cardboard shipping boxes outside
  rect(ctx, wX + 66, GROUND_Y - 16, 16, 16, '#b71540')
  rect(ctx, wX + 68, GROUND_Y - 26, 12, 12, '#e55039')
  // Sign
  rect(ctx, wX + 18, 160, 48, 11, '#0c2461')
  ctx.fillStyle = '#fed330'
  ctx.font = '700 6.5px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('LOGISTICS', wX + 42, 168)
  ctx.textAlign = 'start'

  // -------------------------------------------------------------
  // 11. HOUSE PIP'S COTTAGE (x = 950 to 1020) - House Pip
  // -------------------------------------------------------------
  const cX = 950
  drawChimney(ctx, cX + 44, 125, 10, 35)
  rect(ctx, cX, 162, 70, GROUND_Y - 162, '#f8eed9')
  rect(ctx, cX + 4, 166, 62, GROUND_Y - 170, '#fffdf9')
  // Thatched straw roof
  ctx.fillStyle = '#e1b12c'
  ctx.beginPath()
  ctx.moveTo(cX - 4, 162)
  ctx.lineTo(cX + 35, 134)
  ctx.lineTo(cX + 74, 162)
  ctx.closePath()
  ctx.fill()
  drawWindow(ctx, cX + 10, 182, 14, 16, true, isNight)
  rect(ctx, cX + 38, 194, 16, 48, '#44bd32')
  // Picket garden fence
  for (let f = 0; f < 5; f++) {
    rect(ctx, cX + 56 + f * 5, GROUND_Y - 14, 3, 14, '#ffffff')
  }

  // -------------------------------------------------------------
  // 12. PUTTS PIP'S PUTTING GREEN & DUCK POND (x = 1025 to 1115)
  // -------------------------------------------------------------
  drawPuttingGreenAndPond(ctx, state, timeInfo)
}

/**
 * Draws the Town Square stone fountain with bubbling water spray & ripples
 */
function drawTownSquareFountain(
  ctx: CanvasRenderingContext2D,
  fx: number,
  fy: number,
  state: TownAnimState,
  timeInfo: ChicagoTimeDetails
) {
  // Stone basin outer ring
  rect(ctx, fx - 22, fy - 2, 44, 16, '#718093')
  rect(ctx, fx - 24, fy, 48, 12, '#95a5a6')
  // Water pool in basin
  rect(ctx, fx - 20, fy + 2, 40, 8, timeInfo.isNight ? '#1b4d6e' : '#00a8ff')
  rect(ctx, fx - 16, fy + 3, 32, 6, timeInfo.isNight ? '#276891' : '#4cd137')
  rect(ctx, fx - 18, fy + 3, 36, 5, '#48dbfb')

  // Center tiered pillar
  rect(ctx, fx - 4, fy - 16, 8, 16, '#bdc3c7')
  rect(ctx, fx - 10, fy - 12, 20, 4, '#7f8c8d')
  rect(ctx, fx - 2, fy - 20, 4, 6, '#bdc3c7')

  // Water jets & splashing droplets
  const dropletCount = 6
  for (let d = 0; d < dropletCount; d++) {
    const angle = (d / dropletCount) * Math.PI * 2
    const dist = state.reducedMotion ? 8 : 6 + (Math.sin(state.time * 6 + d) + 1) * 4
    const dx = fx + Math.cos(angle) * dist
    const dy = fy - 10 + Math.sin(angle) * (dist * 0.4)
    rect(ctx, dx, dy, 2, 2, '#ffffff')
  }

  // Center spout bubbling spray
  const sprayY = state.reducedMotion ? -22 : -22 - Math.sin(state.time * 10) * 3
  rect(ctx, fx - 1, fy + sprayY, 3, 4, '#ffffff')
  rect(ctx, fx, fy + sprayY - 2, 1, 2, '#74b9ff')
}

/**
 * Draws manicured Putting Green, Hole Cup, Waving Flag, and Duck Pond for Putts Pip
 */
function drawPuttingGreenAndPond(
  ctx: CanvasRenderingContext2D,
  state: TownAnimState,
  timeInfo: ChicagoTimeDetails
) {
  const gx = 1030
  const gy = GROUND_Y - 4

  // Putting green emerald turf
  ctx.fillStyle = timeInfo.isNight ? '#163824' : '#2ed573'
  ctx.beginPath()
  ctx.ellipse(gx + 40, gy + 12, 44, 20, 0, 0, Math.PI * 2)
  ctx.fill()
  // Lighter turf center
  ctx.fillStyle = timeInfo.isNight ? '#1f4d32' : '#7bed9f'
  ctx.beginPath()
  ctx.ellipse(gx + 40, gy + 12, 32, 12, 0, 0, Math.PI * 2)
  ctx.fill()

  // Putting Cup
  const cupX = 1088
  const cupY = gy + 12
  rect(ctx, cupX - 3, cupY - 2, 6, 4, '#2f3542')
  // Pin / Flagpole
  rect(ctx, cupX, cupY - 28, 2, 28, '#ffffff')
  // Waving Red Pennant Flag ("18")
  const wave = state.reducedMotion ? 0 : Math.sin(state.time * 5) * 2
  ctx.fillStyle = '#ff4757'
  ctx.beginPath()
  ctx.moveTo(cupX + 2, cupY - 28)
  ctx.lineTo(cupX + 16 + wave, cupY - 22)
  ctx.lineTo(cupX + 2, cupY - 16)
  ctx.closePath()
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 5px sans-serif'
  ctx.fillText('18', cupX + 4, cupY - 20)

  // Animated Golf Ball on green
  rect(ctx, state.golfBallX, gy + 12, 3, 3, '#ffffff')

  // Natural Duck Pond (in the lower half at x = 1035 to 1105, y = GROUND_Y + 32)
  const px = 1070
  const py = GROUND_Y + 48
  // River rock rim
  ctx.fillStyle = timeInfo.isNight ? '#222934' : '#8395a7'
  ctx.beginPath()
  ctx.ellipse(px, py, 36, 16, 0, 0, Math.PI * 2)
  ctx.fill()
  // Pond water
  ctx.fillStyle = timeInfo.isNight ? '#183a54' : '#00a8ff'
  ctx.beginPath()
  ctx.ellipse(px, py, 32, 13, 0, 0, Math.PI * 2)
  ctx.fill()
  // Shimmer
  ctx.fillStyle = '#70a1ff'
  ctx.beginPath()
  ctx.ellipse(px + 4, py - 1, 24, 7, 0, 0, Math.PI * 2)
  ctx.fill()

  // Water lily pads with pink blossoms
  rect(ctx, px - 18, py - 3, 6, 4, '#2ed573')
  rect(ctx, px - 17, py - 4, 3, 3, '#ff9ff3')
  rect(ctx, px + 10, py + 2, 7, 4, '#2ed573')
  rect(ctx, px + 12, py + 1, 3, 3, '#ff9ff3')

  // Swaying reeds / cattails at pond edge
  const reedSway = state.reducedMotion ? 0 : Math.sin(state.time * 4) * 2
  for (let r = 0; r < 4; r++) {
    const rx = px + 22 + r * 4
    rect(ctx, rx + reedSway, py - 12, 2, 14, '#4cd137')
    rect(ctx, rx + reedSway - 1, py - 16, 4, 6, '#8b572a') // brown corndog cattail
  }
}

/**
 * Scaled villagers (~2x) with chunky pixel features, eyes, hats, props per bot,
 * idle bobbing, walking cycles, and occasional activity speech bubbles!
 */
export function drawBot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bot: PipBot,
  state: TownAnimState,
  isAtFrontDoor = false,
  showSpeechBubble = false
) {
  const isReduced = state.reducedMotion
  // Subtle idle breathing/bob
  const idleBob = isReduced ? 0 : Math.sin(state.time * 4 + x * 0.1) * 1.8

  ctx.save()
  ctx.translate(Math.round(x), Math.round(y + idleBob))

  // 1. Soft character shadow underneath
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)'
  ctx.beginPath()
  ctx.ellipse(14, 38, 12, 4.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // 2. Walking Cycle & Feet / Legs (~2x chunky)
  let legOffsetL = 0
  let legOffsetR = 0
  const isWalking = bot.id === 'clip_pip' && !isAtFrontDoor
  if (isWalking && !isReduced) {
    const walkPhase = state.time * 10
    legOffsetL = Math.sin(walkPhase) * 4
    legOffsetR = -Math.sin(walkPhase) * 4
  }

  // Legs / Boots
  const shoeColor = '#2d3436'
  rect(ctx, 7, 28 + legOffsetL, 5, 8, shoeColor)
  rect(ctx, 16, 28 + legOffsetR, 5, 8, shoeColor)

  // 3. Torso / Outfit (Chunky pixel block 18px wide x 16px tall)
  let bodyColor = '#57606f'
  let hatColor = ''
  let specialProp = ''

  switch (bot.id) {
    case 'code_pip':
      bodyColor = '#2c3e50' // blacksmith apron
      hatColor = '#7f8c8d'
      specialProp = 'hammer'
      break
    case 'publish_pip':
      bodyColor = '#2980b9' // postal blue
      hatColor = '#2980b9'
      specialProp = 'mail_bag'
      break
    case 'pip':
      bodyColor = '#8e44ad' // mayor purple
      hatColor = '#f39c12'
      specialProp = 'mayor_sash'
      break
    case 'chef_pip':
      bodyColor = '#ffffff' // white chef coat
      hatColor = '#ffffff'
      specialProp = 'toque'
      break
    case 'house_pip':
      bodyColor = '#27ae60' // green housekeeper dress
      hatColor = '#16a085'
      specialProp = 'broom'
      break
    case 'clip_pip':
      bodyColor = '#e67e22' // active orange jacket
      hatColor = '#d35400'
      specialProp = 'camera'
      break
    case 'drop_ship_pip':
      bodyColor = '#fa8231' // logistics vest
      hatColor = '#fed330'
      specialProp = 'box'
      break
    case 'penny':
      bodyColor = '#20bf6b' // banker emerald
      hatColor = '#10ac84'
      specialProp = 'coin'
      break
    case 'putts_pip':
      bodyColor = '#2ed573' // golfer polo
      hatColor = '#ffffff'
      specialProp = 'putter'
      break
    case 'spark':
      bodyColor = '#f7b731' // workshop yellow overalls
      hatColor = '#d35400'
      specialProp = 'glowing_bulb'
      break
    case 'script_pip':
      bodyColor = '#4b6584' // writer slate robe
      hatColor = '#778ca3'
      specialProp = 'quill'
      break
    case 'visuals_pip':
      bodyColor = '#8854d0' // creative violet
      hatColor = '#a55eea'
      specialProp = 'paintbrush'
      break
    default:
      bodyColor = '#0984e3'
      hatColor = '#74b9ff'
      specialProp = 'general'
      break
  }

  // Torso
  rect(ctx, 5, 14, 18, 15, bodyColor)

  // 4. Chunky Head & Face (20px wide x 16px tall)
  rect(ctx, 4, 0, 20, 15, '#ffeaa7')
  // Rosy cheeks
  rect(ctx, 4, 8, 3, 3, '#ffb8b8')
  rect(ctx, 17, 8, 3, 3, '#ffb8b8')

  // Chunky Eyes (3x3 px) with periodic blinking
  const isBlinking = !isReduced && Math.sin(state.time * 2.2 + x) > 0.93
  if (isBlinking) {
    rect(ctx, 8, 7, 3, 1, '#2f3542')
    rect(ctx, 15, 7, 3, 1, '#2f3542')
  } else {
    rect(ctx, 8, 5, 3, 3, '#2f3542')
    rect(ctx, 15, 5, 3, 3, '#2f3542')
    // Highlight glints
    rect(ctx, 9, 5, 1, 1, '#ffffff')
    rect(ctx, 16, 5, 1, 1, '#ffffff')
  }

  // 5. Hats & Headgear per Bot
  if (specialProp === 'toque') {
    // Tall pleated Chef Toque
    rect(ctx, 3, -12, 22, 13, '#ffffff')
    rect(ctx, 5, -16, 18, 5, '#ffffff')
    // Toque pleats
    rect(ctx, 8, -13, 2, 10, '#dfe6e9')
    rect(ctx, 14, -13, 2, 10, '#dfe6e9')
    rect(ctx, 19, -13, 2, 10, '#dfe6e9')
    // Red chef neckerchief
    rect(ctx, 9, 13, 10, 3, '#e74c3c')
  } else if (specialProp === 'glowing_bulb') {
    // Brass goggles on forehead
    rect(ctx, 4, 1, 20, 4, '#d35400')
    rect(ctx, 6, 1, 6, 4, '#00d2d3')
    rect(ctx, 16, 1, 6, 4, '#00d2d3')
    // GLOWING LIGHTBULB atop head with pulsing ambient halo
    const bulbPulse = isReduced ? 0.8 : 0.75 + Math.sin(state.time * 8) * 0.25
    ctx.save()
    ctx.fillStyle = `rgba(254, 211, 48, ${bulbPulse * 0.45})`
    ctx.beginPath()
    ctx.arc(14, -10, 14, 0, Math.PI * 2)
    ctx.fill()
    rect(ctx, 12, -4, 4, 4, '#7f8c8d') // metal base
    rect(ctx, 10, -14, 8, 10, '#fed330') // glass bulb
    rect(ctx, 11, -12, 6, 6, '#fff4b8') // glowing filament
    ctx.restore()
  } else if (specialProp === 'mayor_sash') {
    // Mayor Top Hat with Gold Band
    rect(ctx, 2, -3, 24, 4, '#2d3436')
    rect(ctx, 6, -14, 16, 12, '#2d3436')
    rect(ctx, 6, -5, 16, 3, '#f1c40f') // gold band
    // Golden Mayor Sash diagonally across torso
    ctx.fillStyle = '#f1c40f'
    ctx.beginPath()
    ctx.moveTo(6, 14)
    ctx.lineTo(10, 14)
    ctx.lineTo(22, 28)
    ctx.lineTo(18, 28)
    ctx.closePath()
    ctx.fill()
    // Golden rosette seal
    rect(ctx, 17, 25, 4, 4, '#e67e22')
  } else if (specialProp === 'paintbrush') {
    // Artist Purple Beret
    rect(ctx, 2, -2, 24, 5, '#8854d0')
    rect(ctx, 5, -6, 20, 5, '#6c5ce7')
    rect(ctx, 14, -8, 2, 3, '#a55eea') // stem
  } else if (hatColor) {
    // Cap with visor
    rect(ctx, 3, -1, 22, 4, hatColor)
    rect(ctx, 18, 1, 7, 2, hatColor) // brim
  }

  // 6. Character Props & Custom Animations
  if (specialProp === 'hammer' && !isAtFrontDoor) {
    // Code Pip: Blacksmith Apron straps + Hammer
    rect(ctx, 9, 14, 2, 14, '#b8860b')
    rect(ctx, 17, 14, 2, 14, '#b8860b')
    // Hammer raised or striking
    const hammerHit = isReduced ? 0 : Math.sin(state.time * 8)
    if (hammerHit > 0.3) {
      rect(ctx, 22, 3, 9, 5, '#7f8c8d') // hammer head
      rect(ctx, 21, 6, 3, 13, '#8e44ad') // handle
    } else {
      rect(ctx, 23, 19, 9, 5, '#7f8c8d')
      rect(ctx, 20, 16, 4, 6, '#8e44ad')
    }
  } else if (specialProp === 'mail_bag') {
    // Publish Pip: Mail satchel strap + letter bag
    ctx.fillStyle = '#8b572a'
    ctx.beginPath()
    ctx.moveTo(6, 14)
    ctx.lineTo(9, 14)
    ctx.lineTo(22, 26)
    ctx.lineTo(19, 26)
    ctx.closePath()
    ctx.fill()
    // Leather mail pouch
    rect(ctx, 18, 20, 10, 8, '#6c3e2e')
    // White envelope with red seal poking out
    rect(ctx, 20, 16, 7, 6, '#ffffff')
    rect(ctx, 22, 18, 3, 3, '#e74c3c')
  } else if (specialProp === 'broom' && !isAtFrontDoor) {
    // House Pip: Sweeping motion
    const sweep = isReduced ? 0 : Math.sin(state.time * 7) * 4
    rect(ctx, 19 + sweep, 10, 3, 18, '#b8860b')
    rect(ctx, 17 + sweep, 28, 9, 7, '#e1b12c')
  } else if (specialProp === 'camera') {
    // Clip Pip: Chunky camera + lens + occasional flash snap!
    rect(ctx, 16, 16, 10, 8, '#2f3542')
    rect(ctx, 21, 18, 3, 4, '#00d2d3')
    // Camera flash snap
    if (!isReduced && Math.sin(state.time * 4) > 0.95) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
      ctx.beginPath()
      ctx.arc(24, 18, 14, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (specialProp === 'box') {
    // Drop Ship Pip: Cardboard shipping box
    rect(ctx, 14, 16, 12, 12, '#d35400')
    rect(ctx, 15, 17, 10, 10, '#e67e22')
    rect(ctx, 14, 21, 12, 2, '#fa8231') // packing tape
    rect(ctx, 17, 19, 4, 3, '#ffffff') // shipping label
  } else if (specialProp === 'coin') {
    // Penny: Gleaming giant gold coin with sparkle
    rect(ctx, 18, 14, 9, 9, '#f1c40f')
    rect(ctx, 19, 15, 7, 7, '#fed330')
    ctx.fillStyle = '#d35400'
    ctx.font = '700 7px sans-serif'
    ctx.fillText('$', 21, 21)
  } else if (specialProp === 'putter' && !isAtFrontDoor) {
    // Putts Pip: Golf putter
    rect(ctx, 19, 14, 2, 18, '#bdc3c7')
    rect(ctx, 17, 32, 7, 3, '#2f3542')
  } else if (specialProp === 'quill') {
    // Script Pip: Feather quill pen & scroll
    rect(ctx, 18, 16, 8, 8, '#ffeaa7') // parchment
    // White feather quill
    ctx.fillStyle = '#f5f6fa'
    ctx.beginPath()
    ctx.moveTo(22, 18)
    ctx.lineTo(26, 6)
    ctx.lineTo(24, 6)
    ctx.closePath()
    ctx.fill()
  } else if (specialProp === 'paintbrush') {
    // Visuals Pip: Artist palette + wet paintbrush
    rect(ctx, 18, 18, 9, 8, '#cd6133') // wooden palette
    rect(ctx, 19, 19, 2, 2, '#eb2f06') // red dot
    rect(ctx, 23, 19, 2, 2, '#f6b93b') // yellow dot
    rect(ctx, 21, 22, 2, 2, '#38ada9') // teal dot
    // Slender brush
    rect(ctx, 17, 8, 2, 10, '#b8860b')
    rect(ctx, 16, 6, 4, 3, '#38ada9') // wet paint tip
  }

  // 7. Gage's Front Door Signs (When holding a sign at Gage's front door)
  if (bot.needsGage && isAtFrontDoor) {
    // Wooden signpost in hand
    rect(ctx, -8, 2, 3, 28, '#8b572a')
    // Signboard with gentle bouncing hop and golden amber glow
    const hop = isReduced ? 0 : Math.sin(state.time * 6 + x * 0.1) * 3
    ctx.save()
    // Pulsing halo
    ctx.fillStyle = 'rgba(255, 165, 2, 0.35)'
    ctx.fillRect(-22, -22 + hop, 32, 22)
    // Outer border
    rect(ctx, -20, -20 + hop, 28, 18, '#e67e22')
    // Card face
    rect(ctx, -18, -18 + hop, 24, 14, '#fffae6')
    // Bold alert text
    ctx.fillStyle = '#c0392b'
    ctx.font = '800 8px sans-serif'
    ctx.fillText('?!', -13, -8 + hop)
    ctx.restore()
  }

  // 8. Speech Bubble with Activity Occasionally
  if (showSpeechBubble && bot.activity) {
    drawSpeechBubble(ctx, 14, -16, bot.activity)
  }

  ctx.restore()
}

/**
 * Draws a cute pixel speech bubble with an activity snippet
 */
function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  text: string
) {
  // Format short snippet
  const snippet = text.length > 20 ? `${text.slice(0, 18)}…` : text
  ctx.save()
  ctx.font = '600 6.5px sans-serif'
  const textW = Math.max(34, ctx.measureText(snippet).width + 10)
  const textH = 13
  const bx = Math.round(cx - textW / 2)
  const by = Math.round(cy - textH)

  // Bubble background & border
  rect(ctx, bx - 1, by - 1, textW + 2, textH + 2, '#2f3542')
  rect(ctx, bx, by, textW, textH, '#ffffff')
  // Speech stem pointing down
  rect(ctx, cx - 2, by + textH, 4, 3, '#2f3542')
  rect(ctx, cx - 1, by + textH - 1, 2, 3, '#ffffff')

  ctx.fillStyle = '#2f3542'
  ctx.textAlign = 'center'
  ctx.fillText(snippet, cx, by + 9)
  ctx.restore()
}

/**
 * Draws ambient animals (cozy cat walking & sitting)
 */
export function drawCat(ctx: CanvasRenderingContext2D, state: TownAnimState) {
  const cx = Math.round(state.catX)
  const cy = GROUND_Y + 18
  const dir = state.catDir

  ctx.save()
  ctx.translate(cx, cy)
  if (dir === -1) {
    ctx.scale(-1, 1)
  }

  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.2)'
  ctx.beginPath()
  ctx.ellipse(6, 10, 7, 3, 0, 0, Math.PI * 2)
  ctx.fill()

  // Ginger cat body
  rect(ctx, 1, 3, 9, 6, '#e67e22')
  // Head
  rect(ctx, 7, 0, 6, 6, '#e67e22')
  // Ears
  rect(ctx, 8, -2, 2, 2, '#d35400')
  rect(ctx, 11, -2, 2, 2, '#d35400')
  // Eyes
  rect(ctx, 10, 2, 1, 1, '#2f3542')
  // Legs
  if (state.catState === 'walk') {
    const leg = Math.sin(state.time * 12) * 2
    rect(ctx, 2, 8 + leg, 2, 3, '#d35400')
    rect(ctx, 7, 8 - leg, 2, 3, '#d35400')
  } else {
    rect(ctx, 2, 8, 2, 3, '#d35400')
    rect(ctx, 7, 8, 2, 3, '#d35400')
  }
  // Tail
  const tailSway = Math.sin(state.time * 6) * 2
  rect(ctx, -2, 2 + tailSway, 3, 2, '#e67e22')
  rect(ctx, -4, 0 + tailSway, 3, 2, '#e67e22')

  ctx.restore()
}

/**
 * Draws chimney smoke, forge sparks, and night fireflies
 */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  timeInfo: ChicagoTimeDetails,
  state: TownAnimState
) {
  // 1. Chimney Smoke
  ctx.save()
  for (const p of state.smokeParticles) {
    ctx.fillStyle = timeInfo.isNight
      ? `rgba(180, 190, 210, ${p.alpha * 0.5})`
      : `rgba(240, 240, 240, ${p.alpha * 0.75})`
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 2. Forge Sparks
  ctx.save()
  for (const s of state.sparks) {
    ctx.fillStyle = s.color
    ctx.fillRect(Math.round(s.x), Math.round(s.y), 2.5, 2.5)
  }
  ctx.restore()

  // 3. Fireflies at night
  if (timeInfo.firefliesOn) {
    ctx.save()
    for (const ff of state.fireflies) {
      const alpha = (Math.sin(state.time * ff.speed + ff.phase) + 1) * 0.5
      if (alpha > 0.15) {
        ctx.fillStyle = `rgba(254, 211, 48, ${alpha * 0.85})`
        ctx.beginPath()
        ctx.arc(ff.x, ff.y + Math.sin(state.time + ff.phase) * 6, 2, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }
}
