import puppeteer from 'puppeteer-core'
import { createClient } from '@supabase/supabase-js'
import fs from 'node:fs'
import path from 'node:path'

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const OUT_DIR = path.resolve('demo/frames')
const SUPABASE_URL = 'https://esptevwgjgfvwdxwesgs.supabase.co'
const ANON_KEY = 'sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT'
const ADMIN_KEY = process.env.SUPABASE_SECRET_KEY || ''
const HOUSEHOLD_ID = 'f81ab9b2-0de0-4451-afc1-ce767859de41'

if (!fs.existsSync(OUT_DIR)) {
  fs.mkdirSync(OUT_DIR, { recursive: true })
}

const POINTER_INJECT = `
  (function() {
    if (document.getElementById('demo-touch-pointer')) return;
    const dot = document.createElement('div');
    dot.id = 'demo-touch-pointer';
    dot.style.position = 'fixed';
    dot.style.width = '34px';
    dot.style.height = '34px';
    dot.style.borderRadius = '50%';
    dot.style.background = 'rgba(232, 138, 90, 0.45)';
    dot.style.border = '3px solid #e88a5a';
    dot.style.boxShadow = '0 0 16px rgba(232, 138, 90, 0.75)';
    dot.style.pointerEvents = 'none';
    dot.style.zIndex = '9999999';
    dot.style.transition = 'all 0.16s ease-out';
    dot.style.transform = 'translate(-50%, -50%) scale(0)';
    dot.style.opacity = '0';
    document.body.appendChild(dot);

    window.__showPointer = function(x, y, scale = 1, opacity = 1) {
      dot.style.left = x + 'px';
      dot.style.top = y + 'px';
      dot.style.transform = 'translate(-50%, -50%) scale(' + scale + ')';
      dot.style.opacity = opacity;
    };
    window.__hidePointer = function() {
      dot.style.opacity = '0';
      dot.style.transform = 'translate(-50%, -50%) scale(0)';
    };
  })();
`

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms))
}

async function captureScene(page, frameName) {
  const filePath = path.join(OUT_DIR, `${frameName}.png`)
  await page.screenshot({ path: filePath })
  console.log(`✓ Captured ${frameName}.png`)
}

async function tapTab(page, tabIndex, prefix) {
  const buttons = await page.$$('nav.tabs button')
  if (buttons.length > tabIndex) {
    const btn = buttons[tabIndex]
    const box = await btn.boundingBox()
    const x = box.x + box.width / 2
    const y = box.y + box.height / 2

    // Approach
    await page.evaluate((px, py) => window.__showPointer(px, py, 1.2, 0.8), x, y)
    await sleep(100)
    await captureScene(page, `${prefix}_01_approach`)

    // Press down
    await page.evaluate((px, py) => window.__showPointer(px, py, 0.85, 1), x, y)
    await sleep(90)
    await captureScene(page, `${prefix}_02_tap`)
    await btn.click()

    // Release & hide
    await page.evaluate((px, py) => window.__showPointer(px, py, 1.3, 0.3), x, y)
    await sleep(100)
    await page.evaluate(() => window.__hidePointer())
    await sleep(600)
  }
}

async function run() {
  console.log('Authenticating session with Hilltop Hearth...')
  const sbAnon = createClient(SUPABASE_URL, ANON_KEY)
  const sbAdmin = createClient(SUPABASE_URL, ADMIN_KEY)
  const { data: { session }, error } = await sbAnon.auth.signInAnonymously()
  if (error) throw error
  await sbAdmin.from('household_members').insert({ household_id: HOUSEHOLD_ID, user_id: session.user.id })

  console.log('Launching browser in mobile frame (412x915, 2x DPR)...')
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox']
  })

  const page = await browser.newPage()
  await page.setViewport({ width: 412, height: 915, deviceScaleFactor: 2 })
  await page.goto('http://localhost:4731/')

  // Inject session into localStorage
  await page.evaluate((sess) => {
    localStorage.setItem('sb-esptevwgjgfvwdxwesgs-auth-token', JSON.stringify(sess))
  }, session)

  // 1. Scene 1: Today Dashboard & Living Cottage
  console.log('--- Scene 1: Today Dashboard ---')
  await page.goto('http://localhost:4731/#today', { waitUntil: 'networkidle2' })
  await page.evaluate(POINTER_INJECT)
  await sleep(1200)
  await captureScene(page, 'scene1_01_today')

  // Smooth scroll down to reveal today's agenda & dinner
  await page.evaluate(() => {
    const scroller = document.querySelector('.scroll')
    if (scroller) scroller.scrollTop = 260
  })
  await sleep(600)
  await captureScene(page, 'scene1_02_today_scrolled')

  // Reset scroll
  await page.evaluate(() => {
    const scroller = document.querySelector('.scroll')
    if (scroller) scroller.scrollTop = 0
  })
  await sleep(400)

  // 2. Scene 2: Interactive Chores & Cottage Cheer
  console.log('--- Scene 2: Chores & Interactive Village ---')
  await tapTab(page, 1, 'scene2_tab')
  await captureScene(page, 'scene2_01_chores_view')

  // Click on a chore button
  const choreBtn = await page.$('.chore-card button.btn, button.btn')
  if (choreBtn) {
    const box = await choreBtn.boundingBox()
    if (box) {
      const cx = box.x + box.width / 2
      const cy = box.y + box.height / 2
      await page.evaluate((px, py) => window.__showPointer(px, py, 0.85, 1), cx, cy)
      await sleep(100)
      await captureScene(page, 'scene2_02_chore_click')
      await choreBtn.click()
      await page.evaluate(() => window.__hidePointer())
      await sleep(700)
      await captureScene(page, 'scene2_03_chore_celebrate')
    }
  }

  // 3. Scene 3: Meals & Family Dinners
  console.log('--- Scene 3: Meals & Weekly Dinners ---')
  await tapTab(page, 2, 'scene3_tab')
  await captureScene(page, 'scene3_01_meals_view')

  // 4. Scene 4: Smart Pip Recipe Cards
  console.log('--- Scene 4: Recipes & Smart Pip Cards ---')
  await tapTab(page, 3, 'scene4_tab')
  await captureScene(page, 'scene4_01_recipes_list')

  const recipeOpen = await page.$('.recipe-open, .recipe-tile, .card')
  if (recipeOpen) {
    const box = await recipeOpen.boundingBox()
    if (box) {
      const rx = box.x + box.width / 2
      const ry = box.y + box.height / 2
      await page.evaluate((px, py) => window.__showPointer(px, py, 0.85, 1), rx, ry)
      await sleep(100)
      await captureScene(page, 'scene4_02_recipe_open_tap')
      await recipeOpen.click()
      await page.evaluate(() => window.__hidePointer())
      await sleep(1000)
      await captureScene(page, 'scene4_03_pip_card_modal')
      await page.keyboard.press('Escape')
      await sleep(500)
    }
  }

  // 5. Scene 5: Week Overview & Calendar Integration
  console.log('--- Scene 5: Week Overview ---')
  await tapTab(page, 4, 'scene5_tab')
  await captureScene(page, 'scene5_01_week_view')

  // 6. Scene 6: Household Chat & AI Bot Automation
  console.log('--- Scene 6: Household Chat & House Pip ---')
  await tapTab(page, 5, 'scene6_tab')
  await captureScene(page, 'scene6_01_inbox_view')

  // Tap into input and type a request to House Pip
  const inputEl = await page.$('.composer-row input')
  if (inputEl) {
    const box = await inputEl.boundingBox()
    if (box) {
      const ix = box.x + box.width / 2
      const iy = box.y + box.height / 2
      await page.evaluate((px, py) => window.__showPointer(px, py, 0.85, 1), ix, iy)
      await sleep(100)
      await captureScene(page, 'scene6_02_input_tap')
      await inputEl.click()
      await page.evaluate(() => window.__hidePointer())
      await page.type('.composer-row input', 'Can you plan taco night for Friday?', { delay: 45 })
      await sleep(400)
      await captureScene(page, 'scene6_03_typing_message')
    }
  }

  // 7. Scene 7: Family Hub & 3D Pixar Avatars
  console.log('--- Scene 7: Us / Family Hub ---')
  await tapTab(page, 6, 'scene7_tab')
  await captureScene(page, 'scene7_01_family_view')

  // Return to Today for a clean finale
  console.log('--- Finale: Return to Today ---')
  await tapTab(page, 0, 'scene8_tab')
  await captureScene(page, 'scene8_01_today_finale')

  await browser.close()
  console.log('✨ All high-res live demo frames captured!')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
