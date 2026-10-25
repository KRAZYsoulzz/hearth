import type { PipBot } from './types.ts'
import type { ChicagoTimeDetails } from './timeAndGate.ts'

export const WORLD_W = 1120
export const WORLD_H = 380
export const GROUND_Y = 270

// Helper pixel rect
export function rect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string) {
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
  golfBallX: number
  golfBallDir: 1 | -1
  golfBallTimer: number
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
    birdY: 55,
    clouds: [
      { x: 30, y: 25, speed: 0.15, w: 70 },
      { x: 280, y: 45, speed: 0.1, w: 90 },
      { x: 620, y: 20, speed: 0.18, w: 80 },
      { x: 920, y: 40, speed: 0.12, w: 100 },
    ],
    smokeParticles: [],
    sparks: [],
    fireflies: Array.from({ length: 12 }, (_, i) => ({
      x: 40 + i * 90 + (Math.sin(i * 1.7) * 30),
      y: 280 + (Math.cos(i * 2.3) * 35),
      phase: i * 0.5,
      speed: 0.8 + (i % 3) * 0.3,
    })),
    golfBallX: 1048,
    golfBallDir: 1,
    golfBallTimer: 0,
  }
}

/**
 * Draws the sky, sun/moon, stars, mountains/hills, and ground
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

  // 2. Stars
  if (timeInfo.starsOpacity > 0.05) {
    ctx.save()
    ctx.globalAlpha = timeInfo.starsOpacity
    // Deterministic twinkling stars
    for (let i = 0; i < 45; i++) {
      const sx = (i * 47 + 23) % WORLD_W
      const sy = (i * 29 + 17) % (GROUND_Y - 90)
      const twinkle = Math.sin(state.time * 2 + i * 1.3) * 0.4 + 0.6
      ctx.fillStyle = i % 7 === 0 ? '#ffe082' : i % 5 === 0 ? '#b3e5fc' : '#ffffff'
      ctx.globalAlpha = timeInfo.starsOpacity * twinkle
      ctx.fillRect(sx, sy, 2, 2)
    }
    ctx.restore()
  }

  // 3. Sun or Moon
  if (timeInfo.isNight) {
    // Glowing crescent moon
    const mx = 980
    const my = 48
    ctx.save()
    // Soft outer glow
    ctx.fillStyle = 'rgba(255, 250, 220, 0.12)'
    ctx.beginPath()
    ctx.arc(mx, my, 22, 0, Math.PI * 2)
    ctx.fill()

    // Moon body
    ctx.fillStyle = '#fff9db'
    ctx.beginPath()
    ctx.arc(mx, my, 14, 0, Math.PI * 2)
    ctx.fill()
    // Moon shadow for crescent
    ctx.fillStyle = timeInfo.skyGradient[0]
    ctx.beginPath()
    ctx.arc(mx + 6, my - 2, 12, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  } else {
    // Sun
    const sunX = Math.round(((timeInfo.decimalHour - 6) / 13) * (WORLD_W - 120) + 60)
    const sunY = 50 - Math.sin(((timeInfo.decimalHour - 6) / 13) * Math.PI) * 25
    ctx.save()
    // Corona
    ctx.fillStyle = timeInfo.period === 'dawn' || timeInfo.period === 'dusk' ? 'rgba(255, 160, 60, 0.2)' : 'rgba(255, 230, 120, 0.22)'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 26, 0, Math.PI * 2)
    ctx.fill()
    // Core
    ctx.fillStyle = timeInfo.period === 'dawn' || timeInfo.period === 'dusk' ? '#ff9e64' : '#ffe17d'
    ctx.beginPath()
    ctx.arc(sunX, sunY, 15, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 4. Drifting Clouds
  ctx.save()
  for (const cloud of state.clouds) {
    const cx = Math.round(cloud.x)
    const cy = Math.round(cloud.y)
    const cloudColor = timeInfo.isNight ? 'rgba(40, 52, 75, 0.65)' : timeInfo.period === 'dusk' ? 'rgba(255, 210, 180, 0.8)' : 'rgba(255, 255, 255, 0.85)'
    ctx.fillStyle = cloudColor
    // Pixel cloud shape
    ctx.fillRect(cx + 8, cy, cloud.w - 16, 12)
    ctx.fillRect(cx, cy + 6, cloud.w, 14)
    ctx.fillRect(cx + 14, cy - 6, cloud.w - 30, 12)
  }
  ctx.restore()

  // 5. Birds in day
  if (!timeInfo.isNight && timeInfo.period !== 'dusk') {
    const bx = Math.round(state.birdX)
    const by = Math.round(state.birdY)
    const flap = Math.sin(state.time * 8) > 0 ? 2 : -2
    ctx.fillStyle = '#453831'
    for (let b = 0; b < 3; b++) {
      const ox = bx + b * 16
      const oy = by + b * 6 + Math.sin(state.time * 2 + b) * 3
      ctx.fillRect(ox, oy, 2, 2)
      ctx.fillRect(ox - 3, oy + flap, 3, 2)
      ctx.fillRect(ox + 2, oy + flap, 3, 2)
    }
  }

  // 6. Rolling Hills (Background & Midground)
  const backHillColor = timeInfo.isNight ? '#162338' : timeInfo.period === 'dusk' ? '#5a4d6b' : '#a3cca8'
  ctx.fillStyle = backHillColor
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y)
  for (let x = 0; x <= WORLD_W; x += 40) {
    const y = 195 + Math.sin(x * 0.006 + 0.4) * 24 + Math.cos(x * 0.012) * 14
    ctx.lineTo(x, y)
  }
  ctx.lineTo(WORLD_W, GROUND_Y)
  ctx.closePath()
  ctx.fill()

  const midHillColor = timeInfo.isNight ? '#1d2f44' : timeInfo.period === 'dusk' ? '#786675' : '#7dbb84'
  ctx.fillStyle = midHillColor
  ctx.beginPath()
  ctx.moveTo(0, GROUND_Y)
  for (let x = 0; x <= WORLD_W; x += 30) {
    const y = 222 + Math.sin(x * 0.009 + 1.2) * 18 + Math.cos(x * 0.02) * 10
    ctx.lineTo(x, y)
  }
  ctx.lineTo(WORLD_W, GROUND_Y)
  ctx.closePath()
  ctx.fill()

  // 7. Ground / Cobblestone Road
  const groundBase = timeInfo.isNight ? '#1c242c' : '#5c7a52'
  rect(ctx, 0, GROUND_Y, WORLD_W, WORLD_H - GROUND_Y, groundBase)

  // Cobblestone Main Street
  const pathColor = timeInfo.isNight ? '#272c35' : '#dec4a2'
  const pathShadow = timeInfo.isNight ? '#1a1f26' : '#cbb08d'
  rect(ctx, 0, GROUND_Y + 14, WORLD_W, 70, pathColor)
  // Cobblestone pattern
  for (let x = 0; x < WORLD_W; x += 18) {
    for (let y = GROUND_Y + 16; y < GROUND_Y + 80; y += 10) {
      const offset = (Math.floor(y / 10) % 2) * 9
      rect(ctx, x + offset, y, 16, 8, (x + y) % 3 === 0 ? pathShadow : pathColor)
    }
  }

  // Grassy roadside bottom border
  rect(ctx, 0, GROUND_Y + 84, WORLD_W, WORLD_H - (GROUND_Y + 84), groundBase)

  // Swaying grass tufts along the curb
  const grassColor = timeInfo.isNight ? '#25352c' : '#75a66b'
  const sway = state.reducedMotion ? 0 : Math.sin(state.time * 4) * 2
  for (let x = 8; x < WORLD_W; x += 22) {
    rect(ctx, x, GROUND_Y + 12, 3, 4, grassColor)
    rect(ctx, x + sway, GROUND_Y + 9, 2, 4, grassColor)
    // Tiny roadside flowers occasionally
    if (x % 66 === 0) {
      rect(ctx, x + 1, GROUND_Y + 7, 3, 3, timeInfo.isNight ? '#7a6a94' : '#f9a859')
    }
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
      // Glow spill
      ctx.fillStyle = 'rgba(255, 230, 130, 0.18)'
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6)
    }
  } else if (isNight) {
    // Dark nighttime window
    rect(ctx, x, y, w, h, '#192132')
    rect(ctx, x + Math.floor(w / 2), y, 1, h, '#111724')
    rect(ctx, x, y + Math.floor(h / 2), w, 1, '#111724')
  } else {
    // Day glass with soft blue reflection
    rect(ctx, x, y, w, h, '#a8d7eb')
    rect(ctx, x + 1, y + 1, 3, h - 2, '#d6effa')
    rect(ctx, x + Math.floor(w / 2), y, 1, h, '#5c4637')
    rect(ctx, x, y + Math.floor(h / 2), w, 1, '#5c4637')
  }
}

/**
 * Draws chimney with puffing smoke
 */
function drawChimney(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  rect(ctx, x, y, w, h, '#7c5847')
  rect(ctx, x - 2, y, w + 4, 4, '#573d30')
  rect(ctx, x + 1, y + 4, w - 2, 2, '#926a56')
}

/**
 * Draws all the village buildings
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
  // 1. TOWN HALL (x = 20 to 115) - Pip
  // -------------------------------------------------------------
  const thX = 20
  // Foundation & steps
  rect(ctx, thX - 4, GROUND_Y - 4, 100, 18, '#828d99')
  rect(ctx, thX, GROUND_Y - 10, 92, 6, '#9ba7b4')
  // Main building body
  rect(ctx, thX + 6, 155, 80, 105, '#e8ded1')
  rect(ctx, thX + 6, 155, 80, 6, '#b8a896')
  // Pillars
  for (let p = 0; p < 4; p++) {
    const px = thX + 12 + p * 20
    rect(ctx, px, 161, 8, 99, '#fffdfa')
    rect(ctx, px + 6, 161, 2, 99, '#ddd2c4') // shadow
    rect(ctx, px - 1, 161, 10, 4, '#b8a896') // capital
    rect(ctx, px - 1, 255, 10, 5, '#b8a896') // base
  }
  // Pediment / Triangular roof
  ctx.fillStyle = '#6b4f40'
  ctx.beginPath()
  ctx.moveTo(thX + 2, 155)
  ctx.lineTo(thX + 46, 120)
  ctx.lineTo(thX + 90, 155)
  ctx.closePath()
  ctx.fill()
  // Town hall clock tower
  rect(ctx, thX + 32, 75, 28, 45, '#d4c7b8')
  rect(ctx, thX + 30, 72, 32, 5, '#6b4f40')
  // Clock tower steeple
  ctx.fillStyle = '#4c6572'
  ctx.beginPath()
  ctx.moveTo(thX + 30, 72)
  ctx.lineTo(thX + 46, 40)
  ctx.lineTo(thX + 62, 72)
  ctx.closePath()
  ctx.fill()
  // Clock face
  rect(ctx, thX + 37, 85, 18, 18, '#fffdfa')
  rect(ctx, thX + 39, 87, 14, 14, '#fffae8')
  // Clock hands showing Chicago time
  const hourAngle = ((timeInfo.hour % 12) + timeInfo.minute / 60) * (Math.PI / 6) - Math.PI / 2
  const minuteAngle = (timeInfo.minute / 60) * (Math.PI * 2) - Math.PI / 2
  const clockCenterX = thX + 46
  const clockCenterY = 94
  ctx.strokeStyle = '#3c2a22'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(clockCenterX, clockCenterY)
  ctx.lineTo(clockCenterX + Math.cos(hourAngle) * 4, clockCenterY + Math.sin(hourAngle) * 4)
  ctx.moveTo(clockCenterX, clockCenterY)
  ctx.lineTo(clockCenterX + Math.cos(minuteAngle) * 6, clockCenterY + Math.sin(minuteAngle) * 6)
  ctx.stroke()
  // Town Hall Door
  rect(ctx, thX + 38, 205, 16, 55, '#523829')
  rect(ctx, thX + 40, 207, 12, 53, '#3c271b')
  // Sign
  rect(ctx, thX + 28, 165, 36, 10, '#2e4a5e')
  ctx.fillStyle = '#ffeaa7'
  ctx.font = '600 7px sans-serif'
  ctx.fillText('TOWN HALL', thX + 30, 173)

  // -------------------------------------------------------------
  // 2. THE FORGE (x = 130 to 220) - Code Pip
  // -------------------------------------------------------------
  const fX = 130
  // Chimney
  drawChimney(ctx, fX + 14, 120, 16, 45)
  // Stone forge building
  rect(ctx, fX, 165, 85, 105, '#63656d')
  // Stone texture details
  for (let bx = 0; bx < 85; bx += 14) {
    for (let by = 168; by < 265; by += 12) {
      rect(ctx, fX + bx + ((by % 24 === 0) ? 6 : 0), by, 12, 10, (bx + by) % 5 === 0 ? '#54565e' : '#6d707a')
    }
  }
  // Slanted slate roof
  ctx.fillStyle = '#3a3b42'
  ctx.beginPath()
  ctx.moveTo(fX - 6, 165)
  ctx.lineTo(fX + 42, 135)
  ctx.lineTo(fX + 91, 165)
  ctx.closePath()
  ctx.fill()
  // Forge Open Fire Aperture / Hearth
  rect(ctx, fX + 16, 215, 32, 45, '#2e1c14')
  // Glowing forge fire
  const fireFlicker = Math.sin(state.time * 12) * 3
  rect(ctx, fX + 20, 235 + fireFlicker * 0.3, 24, 25, '#d63031')
  rect(ctx, fX + 23, 240 + fireFlicker * 0.5, 18, 20, '#e17055')
  rect(ctx, fX + 26, 245 + fireFlicker, 12, 15, '#ffeaa7')
  // Forge window (lit if overnight or night)
  const forgeLit = (overnightMap.get('forge') || isNight) ?? false
  drawWindow(ctx, fX + 58, 185, 18, 20, forgeLit, isNight)
  // Sign "FORGE"
  rect(ctx, fX + 24, 172, 38, 12, '#3c2a22')
  ctx.fillStyle = '#ff9f43'
  ctx.font = '700 8px sans-serif'
  ctx.fillText('FORGE', fX + 28, 181)

  // -------------------------------------------------------------
  // 3. POST OFFICE (x = 230 to 315) - Publish Pip
  // -------------------------------------------------------------
  const poX = 230
  // Post office wood building
  rect(ctx, poX, 170, 80, 100, '#e5d9c5')
  // Blue timber trim
  rect(ctx, poX, 170, 80, 6, '#3867d6')
  rect(ctx, poX, 170, 5, 100, '#3867d6')
  rect(ctx, poX + 75, 170, 5, 100, '#3867d6')
  // Blue pitched roof
  ctx.fillStyle = '#2d55b8'
  ctx.beginPath()
  ctx.moveTo(poX - 5, 170)
  ctx.lineTo(poX + 40, 142)
  ctx.lineTo(poX + 85, 170)
  ctx.closePath()
  ctx.fill()
  // Post office windows
  const poLit = (overnightMap.get('post_office') || isNight) ?? false
  drawWindow(ctx, poX + 10, 190, 18, 22, poLit, isNight)
  drawWindow(ctx, poX + 52, 190, 18, 22, poLit, isNight)
  // Door & Mail slot
  rect(ctx, poX + 32, 218, 16, 52, '#4b6584')
  rect(ctx, poX + 35, 238, 10, 3, '#fed330') // brass mail slot
  // Postal sign
  rect(ctx, poX + 18, 154, 44, 13, '#3867d6')
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 7px sans-serif'
  ctx.fillText('POST OFFICE', poX + 20, 163)

  // -------------------------------------------------------------
  // 4. GAGE'S COTTAGE & FRONT DOOR (x = 330 to 430)
  // -------------------------------------------------------------
  const gX = 330
  // Chimney
  drawChimney(ctx, gX + 68, 115, 16, 50)
  // Two-story cottage
  rect(ctx, gX, 160, 95, 110, '#f5ebe0')
  // Timber cross beams
  rect(ctx, gX, 160, 95, 5, '#5d4037')
  rect(ctx, gX, 210, 95, 4, '#5d4037')
  rect(ctx, gX + 28, 160, 4, 110, '#5d4037')
  rect(ctx, gX + 64, 160, 4, 110, '#5d4037')
  // Red tile roof
  ctx.fillStyle = '#c0392b'
  ctx.beginPath()
  ctx.moveTo(gX - 8, 160)
  ctx.lineTo(gX + 48, 122)
  ctx.lineTo(gX + 103, 160)
  ctx.closePath()
  ctx.fill()
  // Windows
  drawWindow(ctx, gX + 8, 175, 16, 18, isNight, isNight)
  drawWindow(ctx, gX + 72, 175, 16, 18, isNight, isNight)
  // Flower boxes below windows
  rect(ctx, gX + 6, 193, 20, 4, '#5d4037')
  rect(ctx, gX + 7, 191, 5, 3, '#eb4d4b')
  rect(ctx, gX + 14, 191, 5, 3, '#f9ca24')
  rect(ctx, gX + 70, 193, 20, 4, '#5d4037')
  rect(ctx, gX + 72, 191, 5, 3, '#6ab04c')
  rect(ctx, gX + 78, 191, 5, 3, '#eb4d4b')
  // Front Porch & Oak Door
  rect(ctx, gX + 34, 212, 28, 58, '#5d4037') // Doorframe
  rect(ctx, gX + 36, 214, 24, 56, '#3e2723') // Oak door
  rect(ctx, gX + 54, 242, 3, 3, '#f1c40f') // Brass knob
  // Porch roof awning
  rect(ctx, gX + 30, 208, 36, 5, '#8b0000')
  // Welcome mat
  rect(ctx, gX + 36, 267, 24, 4, '#795548')
  // Front Porch Sign "GAGE'S HEARTH"
  rect(ctx, gX + 31, 197, 34, 9, '#ffffff')
  ctx.fillStyle = '#5d4037'
  ctx.font = '700 6px sans-serif'
  ctx.fillText("GAGE'S DOOR", gX + 33, 204)

  // -------------------------------------------------------------
  // 5. PRODUCTION STUDIO (x = 445 to 540) - Script Pip & Visuals Pip
  // -------------------------------------------------------------
  const sX = 445
  rect(ctx, sX, 170, 90, 100, '#34495e')
  // Brick roofline
  rect(ctx, sX - 4, 166, 98, 6, '#2c3e50')
  // Large studio glass wall / window
  drawWindow(ctx, sX + 12, 185, 30, 36, true, isNight)
  drawWindow(ctx, sX + 50, 185, 30, 36, true, isNight)
  // Neon "STUDIO" Sign
  const neonGlow = Math.sin(state.time * 3) * 0.2 + 0.8
  rect(ctx, sX + 24, 148, 44, 16, '#1e272e')
  ctx.fillStyle = `rgba(165, 94, 234, ${neonGlow})`
  ctx.font = '800 9px sans-serif'
  ctx.fillText('STUDIO', sX + 29, 160)
  // Studio Door
  rect(ctx, sX + 36, 228, 20, 42, '#2c3e50')
  rect(ctx, sX + 38, 230, 16, 40, '#4b6584')

  // -------------------------------------------------------------
  // 6. CHEF PIP'S KITCHEN & BAKERY (x = 555 to 645) - Chef Pip
  // -------------------------------------------------------------
  const kX = 555
  // Kitchen Chimney
  drawChimney(ctx, kX + 65, 125, 15, 45)
  // Brick bakery walls
  rect(ctx, kX, 170, 85, 100, '#d35400')
  for (let bx = 0; bx < 85; bx += 12) {
    for (let by = 172; by < 270; by += 10) {
      rect(ctx, kX + bx + ((by % 20 === 0) ? 6 : 0), by, 10, 8, '#e67e22')
    }
  }
  // Striped Awning (white & red)
  for (let a = 0; a < 8; a++) {
    rect(ctx, kX + a * 11, 165, 11, 12, a % 2 === 0 ? '#e74c3c' : '#ffffff')
  }
  // Kitchen Windows
  drawWindow(ctx, kX + 10, 190, 24, 26, true, isNight)
  // Door
  rect(ctx, kX + 50, 215, 20, 55, '#78281f')
  // Menu Chalkboard Sign on the path
  rect(ctx, kX + 4, 242, 38, 26, '#2c3e50')
  rect(ctx, kX + 2, 240, 42, 3, '#795548') // Frame
  ctx.fillStyle = '#f1f2f6'
  ctx.font = '700 5.5px sans-serif'
  ctx.fillText("TONIGHT'S DINNER", kX + 5, 249)
  ctx.fillStyle = '#feca57'
  ctx.font = '600 6px sans-serif'
  ctx.fillText('Dinner TBD', kX + 8, 258)

  // -------------------------------------------------------------
  // 7. LIGHTBULB WORKSHOP (x = 660 to 735) - Spark
  // -------------------------------------------------------------
  const lX = 660
  rect(ctx, lX, 175, 75, 95, '#57606f')
  rect(ctx, lX - 3, 172, 81, 6, '#2f3542')
  // Brass pipes along wall
  rect(ctx, lX + 6, 185, 4, 80, '#eccc68')
  rect(ctx, lX + 6, 210, 20, 4, '#eccc68')
  // Glowing Edison Lightbulbs hanging outside
  const bulbGlow = Math.sin(state.time * 5) * 0.3 + 0.7
  for (let b = 0; b < 3; b++) {
    const bx = lX + 18 + b * 20
    rect(ctx, bx + 2, 168, 1, 10, '#2f3542') // wire
    rect(ctx, bx, 178, 5, 6, `rgba(255, 214, 10, ${bulbGlow})`)
    if (isNight) {
      ctx.fillStyle = 'rgba(255, 214, 10, 0.2)'
      ctx.beginPath()
      ctx.arc(bx + 2.5, 181, 9, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  // Workshop Window
  drawWindow(ctx, lX + 38, 195, 24, 22, true, isNight)
  // Door
  rect(ctx, lX + 12, 222, 18, 48, '#2f3542')
  // Sign
  rect(ctx, lX + 16, 156, 42, 12, '#eccc68')
  ctx.fillStyle = '#2f3542'
  ctx.font = '700 6.5px sans-serif'
  ctx.fillText('IDEAS LAB', lX + 19, 165)

  // -------------------------------------------------------------
  // 8. THE BANK (x = 750 to 830) - Penny
  // -------------------------------------------------------------
  const bX = 750
  // Neoclassical stone building
  rect(ctx, bX - 2, GROUND_Y - 4, 84, 16, '#a4b0be')
  rect(ctx, bX, 168, 80, 102, '#ced6e0')
  // Marble Pillars
  for (let p = 0; p < 3; p++) {
    rect(ctx, bX + 8 + p * 28, 174, 8, 92, '#f1f2f6')
    rect(ctx, bX + 6 + p * 28, 172, 12, 3, '#a4b0be')
  }
  // Pediment
  ctx.fillStyle = '#747d8c'
  ctx.beginPath()
  ctx.moveTo(bX - 4, 168)
  ctx.lineTo(bX + 40, 140)
  ctx.lineTo(bX + 84, 168)
  ctx.closePath()
  ctx.fill()
  // Gold Coin Emblem in Pediment
  ctx.fillStyle = '#ffa502'
  ctx.beginPath()
  ctx.arc(bX + 40, 155, 7, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#747d8c'
  ctx.font = '700 7px sans-serif'
  ctx.fillText('$', bX + 38, 158)
  // Bank Door / Vault
  rect(ctx, bX + 30, 215, 20, 52, '#2f3542')
  rect(ctx, bX + 33, 218, 14, 46, '#57606f')
  ctx.fillStyle = '#ffa502'
  ctx.beginPath()
  ctx.arc(bX + 40, 240, 4, 0, Math.PI * 2)
  ctx.fill()

  // -------------------------------------------------------------
  // 9. WAREHOUSE (x = 845 to 925) - Drop Ship Pip
  // -------------------------------------------------------------
  const wX = 845
  // Corrugated Warehouse
  rect(ctx, wX, 175, 80, 95, '#7f8c8d')
  for (let wx = 0; wx < 80; wx += 6) {
    rect(ctx, wX + wx, 175, 2, 95, '#95a5a6')
  }
  // Industrial angled roof
  ctx.fillStyle = '#34495e'
  ctx.beginPath()
  ctx.moveTo(wX - 4, 175)
  ctx.lineTo(wX + 40, 152)
  ctx.lineTo(wX + 84, 175)
  ctx.closePath()
  ctx.fill()
  // Roll-up bay door
  rect(ctx, wX + 16, 212, 36, 58, '#bdc3c7')
  for (let r = 216; r < 270; r += 6) {
    rect(ctx, wX + 16, r, 36, 2, '#7f8c8d')
  }
  // Stacked Wooden Shipping Crates outside
  rect(ctx, wX + 56, 245, 14, 14, '#d35400')
  rect(ctx, wX + 57, 246, 12, 12, '#e67e22')
  rect(ctx, wX + 57, 252, 12, 1, '#ba4a00')
  rect(ctx, wX + 66, 233, 13, 13, '#e67e22')
  rect(ctx, wX + 67, 234, 11, 11, '#f39c12')
  // Warehouse Sign
  rect(ctx, wX + 18, 185, 44, 12, '#2c3e50')
  ctx.fillStyle = '#f1c40f'
  ctx.font = '700 7px sans-serif'
  ctx.fillText('DEPOT & LOGISTICS', wX + 20, 194)

  // -------------------------------------------------------------
  // 10. HOUSE PIP'S COTTAGE (x = 940 to 1010) - House Pip
  // -------------------------------------------------------------
  const hpX = 940
  // Cozy thatched cottage
  rect(ctx, hpX, 178, 65, 92, '#f5deb3')
  // Thatched roof
  ctx.fillStyle = '#b8860b'
  ctx.beginPath()
  ctx.moveTo(hpX - 6, 178)
  ctx.lineTo(hpX + 32, 145)
  ctx.lineTo(hpX + 71, 178)
  ctx.closePath()
  ctx.fill()
  // Windows
  drawWindow(ctx, hpX + 8, 195, 16, 18, isNight, isNight)
  // Door
  rect(ctx, hpX + 38, 222, 16, 48, '#6b4f40')
  // Picket fence
  for (let f = 0; f < 6; f++) {
    rect(ctx, hpX - 16 + f * 7, 256, 3, 14, '#ffffff')
  }
  rect(ctx, hpX - 18, 260, 42, 2, '#ffffff')

  // -------------------------------------------------------------
  // 11. PUTTING GREEN (x = 1020 to 1105) - Putts Pip
  // -------------------------------------------------------------
  const pgX = 1020
  // Lush Putting Green turf
  rect(ctx, pgX, GROUND_Y - 5, 88, 30, '#27ae60')
  rect(ctx, pgX + 4, GROUND_Y - 7, 80, 5, '#2ecc71')
  // Sand Bunker
  rect(ctx, pgX + 10, GROUND_Y + 14, 22, 8, '#f1c40f')
  rect(ctx, pgX + 12, GROUND_Y + 16, 18, 5, '#f39c12')
  // Putting Hole & Pin Flag
  const holeX = pgX + 68
  const holeY = GROUND_Y + 4
  rect(ctx, holeX, holeY, 6, 2, '#1e272e')
  // Flagstick
  rect(ctx, holeX + 2, holeY - 26, 2, 26, '#f1f2f6')
  // Fluttering Red Flag
  const flagFlutter = state.reducedMotion ? 0 : Math.sin(state.time * 6) * 2
  ctx.fillStyle = '#e74c3c'
  ctx.beginPath()
  ctx.moveTo(holeX + 4, holeY - 26)
  ctx.lineTo(holeX + 14 + flagFlutter, holeY - 21)
  ctx.lineTo(holeX + 4, holeY - 16)
  ctx.closePath()
  ctx.fill()

  // -------------------------------------------------------------
  // LAMP POSTS ALONG THE ROAD
  // -------------------------------------------------------------
  const lampXs = [118, 320, 545, 738, 930]
  for (const lx of lampXs) {
    drawLampPost(ctx, lx, GROUND_Y - 32, timeInfo.lampPostsOn, state)
  }
}

/**
 * Draws an ornate Victorian pixel lamp post
 */
function drawLampPost(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  isOn: boolean,
  state: TownAnimState
) {
  // Post base & shaft
  rect(ctx, x - 2, y + 42, 6, 4, '#2f3542')
  rect(ctx, x - 1, y + 8, 4, 34, '#2f3542')
  // Lantern bracket & frame
  rect(ctx, x - 4, y + 4, 10, 4, '#2f3542')
  rect(ctx, x - 5, y - 4, 12, 8, '#2f3542')
  // Cap
  rect(ctx, x - 3, y - 8, 8, 4, '#2f3542')

  if (isOn) {
    const flicker = Math.sin(state.time * 7 + x) * 0.08 + 0.92
    // Glowing lantern core
    rect(ctx, x - 3, y - 2, 8, 6, '#ffeaa7')
    rect(ctx, x - 2, y - 1, 6, 4, '#ffffff')
    // Radial warm illumination pool on the street
    ctx.save()
    const glowGrad = ctx.createRadialGradient(x + 1, y, 4, x + 1, y + 36, 48)
    glowGrad.addColorStop(0, `rgba(255, 234, 167, ${0.45 * flicker})`)
    glowGrad.addColorStop(0.5, `rgba(255, 204, 100, ${0.18 * flicker})`)
    glowGrad.addColorStop(1, 'rgba(255, 204, 100, 0)')
    ctx.fillStyle = glowGrad
    ctx.beginPath()
    ctx.arc(x + 1, y + 16, 46, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  } else {
    // Unlit daytime glass
    rect(ctx, x - 3, y - 2, 8, 6, '#a4b0be')
  }
}

/**
 * Draws a cute pixel Pip character
 */
export function drawBot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  bot: PipBot,
  state: TownAnimState,
  isAtFrontDoor = false
) {
  const isReduced = state.reducedMotion
  const walkBob = isReduced ? 0 : Math.sin(state.time * 6 + x) * 1.5

  ctx.save()
  ctx.translate(Math.round(x), Math.round(y + walkBob))

  // 1. Shadow underneath
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'
  ctx.beginPath()
  ctx.ellipse(8, 24, 7, 3, 0, 0, Math.PI * 2)
  ctx.fill()

  // 2. Base Character Body (16x22 px)
  // Legs/Shoes
  rect(ctx, 4, 18, 3, 5, '#2f3542')
  rect(ctx, 9, 18, 3, 5, '#2f3542')

  // Body / Clothes customized per bot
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
      bodyColor = '#2980b9' // postman blue
      hatColor = '#2980b9'
      specialProp = 'letter'
      break
    case 'pip':
      bodyColor = '#8e44ad' // mayor purple / Hearth crest
      hatColor = '#f39c12'
      specialProp = 'clipboard'
      break
    case 'chef_pip':
      bodyColor = '#c0392b' // chef apron
      hatColor = '#ffffff'
      specialProp = 'ladle'
      break
    case 'house_pip':
      bodyColor = '#27ae60' // maid / housekeeper apron
      hatColor = '#16a085'
      specialProp = 'broom'
      break
    case 'clip_pip':
      bodyColor = '#d35400' // active runner
      hatColor = '#e67e22'
      specialProp = 'camera'
      break
    case 'visuals_pip':
      bodyColor = '#8854d0' // creative violet
      hatColor = '#a55eea'
      specialProp = 'palette'
      break
    case 'script_pip':
      bodyColor = '#4b6584' // writer slate
      hatColor = '#778ca3'
      specialProp = 'quill'
      break
    case 'drop_ship_pip':
      bodyColor = '#fa8231' // logistics orange
      hatColor = '#fed330'
      specialProp = 'box'
      break
    case 'penny':
      bodyColor = '#20bf6b' // banker green
      hatColor = '#26de81'
      specialProp = 'coin'
      break
    case 'putts_pip':
      bodyColor = '#2ed573' // golfer polo
      hatColor = '#ffffff'
      specialProp = 'putter'
      break
    case 'spark':
      bodyColor = '#f7b731' // workshop yellow
      hatColor = '#eb3b5a'
      specialProp = 'goggles'
      break
  }

  // Torso / Outfit
  rect(ctx, 3, 9, 10, 10, bodyColor)
  // Head / Face
  rect(ctx, 3, 1, 10, 9, '#ffeaa7')
  // Rosy cheeks
  rect(ctx, 3, 6, 2, 2, '#ffb8b8')
  rect(ctx, 11, 6, 2, 2, '#ffb8b8')
  // Eyes (blink periodically)
  const isBlinking = !isReduced && Math.sin(state.time * 2 + x) > 0.94
  if (isBlinking) {
    rect(ctx, 5, 5, 2, 1, '#2f3542')
    rect(ctx, 9, 5, 2, 1, '#2f3542')
  } else {
    rect(ctx, 5, 4, 2, 2, '#2f3542')
    rect(ctx, 9, 4, 2, 2, '#2f3542')
  }

  // Hats & Headgear
  if (bot.id === 'chef_pip') {
    // Tall chef toque
    rect(ctx, 2, -6, 12, 7, '#ffffff')
    rect(ctx, 3, -8, 10, 3, '#ffffff')
  } else if (bot.id === 'spark') {
    // Brass goggles on forehead
    rect(ctx, 3, 1, 10, 3, '#d35400')
    rect(ctx, 4, 1, 3, 2, '#00d2d3')
    rect(ctx, 9, 1, 3, 2, '#00d2d3')
    // Floating idea spark lightbulb
    const sparkPulse = Math.sin(state.time * 8) * 2
    rect(ctx, 6, -8 + sparkPulse, 4, 5, '#fed330')
  } else if (hatColor) {
    // Cap/Visor
    rect(ctx, 2, 0, 12, 3, hatColor)
    rect(ctx, 11, 2, 4, 1, hatColor) // brim
  }

  // Props & Custom Animations
  if (specialProp === 'hammer' && !isAtFrontDoor) {
    // Hammer raised or striking
    const hammerAngle = isReduced ? 0 : Math.sin(state.time * 8)
    if (hammerAngle > 0.2) {
      rect(ctx, 13, 2, 5, 3, '#7f8c8d')
      rect(ctx, 13, 5, 2, 8, '#8e44ad')
    } else {
      rect(ctx, 14, 14, 5, 3, '#7f8c8d')
      rect(ctx, 12, 12, 3, 4, '#8e44ad')
    }
  } else if (specialProp === 'letter') {
    // White envelope with red seal
    rect(ctx, 12, 11, 6, 5, '#ffffff')
    rect(ctx, 14, 13, 2, 2, '#e74c3c')
  } else if (specialProp === 'broom' && !isAtFrontDoor) {
    // Sweeping motion
    const sweep = isReduced ? 0 : Math.sin(state.time * 7) * 3
    rect(ctx, 11 + sweep, 10, 2, 12, '#b8860b')
    rect(ctx, 10 + sweep, 21, 6, 4, '#e1b12c')
  } else if (specialProp === 'camera') {
    // Camera
    rect(ctx, 11, 10, 6, 5, '#2f3542')
    rect(ctx, 15, 11, 2, 3, '#00d2d3')
    // Occasional camera flash snap
    if (!isReduced && Math.sin(state.time * 4) > 0.95) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)'
      ctx.beginPath()
      ctx.arc(17, 12, 10, 0, Math.PI * 2)
      ctx.fill()
    }
  } else if (specialProp === 'ladle') {
    rect(ctx, 12, 8, 2, 8, '#795548')
    rect(ctx, 13, 7, 3, 3, '#95a5a6')
  } else if (specialProp === 'box') {
    rect(ctx, 10, 10, 7, 7, '#d35400')
    rect(ctx, 11, 11, 5, 5, '#e67e22')
  } else if (specialProp === 'coin') {
    rect(ctx, 12, 9, 5, 5, '#f1c40f')
    rect(ctx, 13, 10, 3, 3, '#f39c12')
  } else if (specialProp === 'putter' && !isAtFrontDoor) {
    rect(ctx, 12, 10, 2, 12, '#95a5a6')
    rect(ctx, 11, 22, 5, 2, '#34495e')
  }

  // 3. NeedsGage Sign (When at Gage's front door or needsGage = true)
  if (bot.needsGage && isAtFrontDoor) {
    // Signpost in hands
    rect(ctx, -5, 0, 2, 18, '#8b572a') // pole
    // Big Signboard
    const hop = isReduced ? 0 : Math.sin(state.time * 6) * 2
    rect(ctx, -14, -14 + hop, 20, 14, '#fffae6')
    rect(ctx, -15, -15 + hop, 22, 16, '#e17055') // amber alert border
    rect(ctx, -13, -13 + hop, 18, 12, '#fffae6')
    // Big exclamation or question mark
    ctx.fillStyle = '#d63031'
    ctx.font = '800 10px monospace'
    ctx.fillText('?!', -11, -3 + hop)
  }

  // Name tag above head
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'
  const tagW = Math.max(28, bot.name.length * 4.8)
  rect(ctx, 8 - tagW / 2, -10, tagW, 8, 'rgba(30, 25, 22, 0.75)')
  ctx.fillStyle = bot.needsGage ? '#ffeaa7' : '#ffffff'
  ctx.font = '700 6px sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(bot.name, 8, -4)
  ctx.textAlign = 'start'

  ctx.restore()
}

/**
 * Draws ambient animals (cozy cat)
 */
export function drawCat(ctx: CanvasRenderingContext2D, state: TownAnimState) {
  const cx = Math.round(state.catX)
  const cy = GROUND_Y + 44
  const dir = state.catDir
  const isReduced = state.reducedMotion

  ctx.save()
  ctx.translate(cx, cy)
  if (dir === -1) {
    ctx.scale(-1, 1)
  }

  // Orange tabby cat
  const catColor = '#e67e22'
  const stripeColor = '#d35400'

  if (state.catState === 'walk') {
    const legSwing = isReduced ? 0 : Math.sin(state.time * 8) * 2
    // Body
    rect(ctx, 2, 2, 11, 6, catColor)
    rect(ctx, 5, 2, 2, 5, stripeColor)
    rect(ctx, 9, 2, 2, 5, stripeColor)
    // Head & Ears
    rect(ctx, 11, -1, 6, 6, catColor)
    rect(ctx, 12, -4, 2, 3, catColor)
    rect(ctx, 16, -4, 2, 3, catColor)
    // Eyes
    rect(ctx, 15, 1, 1, 1, '#2c3e50')
    // Legs
    rect(ctx, 3 + legSwing, 8, 2, 4, catColor)
    rect(ctx, 10 - legSwing, 8, 2, 4, catColor)
    // Tail
    const tailWag = isReduced ? 0 : Math.sin(state.time * 6) * 2
    rect(ctx, -1, 1 + tailWag, 3, 2, catColor)
    rect(ctx, -3, -1 + tailWag, 3, 2, catColor)
  } else {
    // Sitting & swishing tail
    rect(ctx, 2, 2, 8, 8, catColor)
    rect(ctx, 4, -3, 6, 6, catColor)
    rect(ctx, 5, -6, 2, 3, catColor)
    rect(ctx, 8, -6, 2, 3, catColor)
    rect(ctx, 7, -1, 1, 1, '#2c3e50') // eyes
    // Curled Tail
    const tailSwish = isReduced ? 0 : Math.sin(state.time * 4) * 3
    rect(ctx, 9 + tailSwish, 6, 4, 2, catColor)
  }

  ctx.restore()
}

/**
 * Draws dynamic particles: chimney smoke, forge sparks, fireflies
 */
export function drawParticles(
  ctx: CanvasRenderingContext2D,
  timeInfo: ChicagoTimeDetails,
  state: TownAnimState
) {
  // 1. Chimney Smoke
  ctx.save()
  for (const p of state.smokeParticles) {
    ctx.fillStyle = `rgba(220, 225, 235, ${p.alpha * (timeInfo.isNight ? 0.35 : 0.6)})`
    ctx.beginPath()
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // 2. Forge Sparks
  ctx.save()
  for (const s of state.sparks) {
    ctx.fillStyle = s.color
    ctx.fillRect(Math.round(s.x), Math.round(s.y), 2, 2)
  }
  ctx.restore()

  // 3. Fireflies at night
  if (timeInfo.firefliesOn) {
    ctx.save()
    for (const f of state.fireflies) {
      const glow = Math.sin(state.time * f.speed + f.phase) * 0.5 + 0.5
      if (glow > 0.15) {
        ctx.fillStyle = `rgba(186, 255, 41, ${glow * 0.85})`
        ctx.fillRect(Math.round(f.x), Math.round(f.y), 2, 2)
        ctx.fillStyle = `rgba(230, 255, 120, ${glow * 0.25})`
        ctx.beginPath()
        ctx.arc(f.x + 1, f.y + 1, 5, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    ctx.restore()
  }

  // 4. Golf Ball on putting green
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(state.golfBallX, GROUND_Y + 4, 2, 0, Math.PI * 2)
  ctx.fill()
}
