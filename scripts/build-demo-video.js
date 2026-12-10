import { execSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'

const DEMO_DIR = path.resolve('demo')
const FRAMES_DIR = path.join(DEMO_DIR, 'frames')
const AUDIO_DIR = path.join(DEMO_DIR, 'audio')
const SECTIONS_DIR = path.join(DEMO_DIR, 'sections')

if (!fs.existsSync(SECTIONS_DIR)) {
  fs.mkdirSync(SECTIONS_DIR, { recursive: true })
}

// 8 Sections matching voiceover durations
const SECTIONS = [
  {
    id: 'sec1_intro',
    audio: path.join(AUDIO_DIR, 'sec1_intro.mp3'),
    duration: 6.864,
    slides: [
      { frame: 'scene1_01_today.png', dur: 6.864 }
    ]
  },
  {
    id: 'sec2_today',
    audio: path.join(AUDIO_DIR, 'sec2_today.mp3'),
    duration: 8.328,
    slides: [
      { frame: 'scene1_01_today.png', dur: 3.5 },
      { frame: 'scene1_02_today_scrolled.png', dur: 4.828 }
    ]
  },
  {
    id: 'sec3_chores',
    audio: path.join(AUDIO_DIR, 'sec3_chores.mp3'),
    duration: 8.112,
    slides: [
      { frame: 'scene2_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene2_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene2_01_chores_view.png', dur: 7.012 }
    ]
  },
  {
    id: 'sec4_meals',
    audio: path.join(AUDIO_DIR, 'sec4_meals.mp3'),
    duration: 7.608,
    slides: [
      { frame: 'scene3_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene3_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene3_01_meals_view.png', dur: 6.508 }
    ]
  },
  {
    id: 'sec5_recipes',
    audio: path.join(AUDIO_DIR, 'sec5_recipes.mp3'),
    duration: 8.736,
    slides: [
      { frame: 'scene4_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene4_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene4_01_recipes_list.png', dur: 1.8 },
      { frame: 'scene4_02_recipe_open_tap.png', dur: 0.6 },
      { frame: 'scene4_03_pip_card_modal.png', dur: 5.236 }
    ]
  },
  {
    id: 'sec6_week',
    audio: path.join(AUDIO_DIR, 'sec6_week.mp3'),
    duration: 6.984,
    slides: [
      { frame: 'scene5_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene5_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene5_01_week_view.png', dur: 5.884 }
    ]
  },
  {
    id: 'sec7_inbox',
    audio: path.join(AUDIO_DIR, 'sec7_inbox.mp3'),
    duration: 9.096,
    slides: [
      { frame: 'scene6_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene6_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene6_01_inbox_view.png', dur: 2.2 },
      { frame: 'scene6_02_input_tap.png', dur: 0.8 },
      { frame: 'scene6_03_typing_message.png', dur: 4.996 }
    ]
  },
  {
    id: 'sec8_family',
    audio: path.join(AUDIO_DIR, 'sec8_family.mp3'),
    duration: 4.344,
    slides: [
      { frame: 'scene7_tab_01_approach.png', dur: 0.6 },
      { frame: 'scene7_tab_02_tap.png', dur: 0.5 },
      { frame: 'scene7_01_family_view.png', dur: 1.6 },
      { frame: 'scene8_01_today_finale.png', dur: 1.644 }
    ]
  }
]

console.log('Rendering section clips...')
const sectionVideoPaths = []

for (let i = 0; i < SECTIONS.length; i++) {
  const sec = SECTIONS[i]
  const listFile = path.join(SECTIONS_DIR, `${sec.id}_concat.txt`)
  let listContent = ''
  for (const s of sec.slides) {
    const framePath = path.join(FRAMES_DIR, s.frame).replace(/\\/g, '/')
    listContent += `file '${framePath}'\nduration ${s.dur}\n`
  }
  // ffmpeg concat demuxer requires repeating the last file
  const lastFrame = path.join(FRAMES_DIR, sec.slides[sec.slides.length - 1].frame).replace(/\\/g, '/')
  listContent += `file '${lastFrame}'\n`
  fs.writeFileSync(listFile, listContent, 'utf8')

  const secOut = path.join(SECTIONS_DIR, `${sec.id}.mp4`)
  sectionVideoPaths.push(secOut)

  console.log(`Compiling section ${i + 1}/${SECTIONS.length}: ${sec.id}...`)
  const cmd = `ffmpeg -y -f concat -safe 0 -i "${listFile}" -i "${sec.audio}" -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest "${secOut}"`
  execSync(cmd, { stdio: 'ignore' })
  console.log(`✓ Section ${sec.id}.mp4 compiled`)
}

// Concat all sections into final full demo
console.log('Concatenating all sections into hearth_promo_demo.mp4...')
const fullListFile = path.join(DEMO_DIR, 'full_concat.txt')
let fullListContent = ''
for (const p of sectionVideoPaths) {
  fullListContent += `file '${p.replace(/\\/g, '/')}'\n`
}
fs.writeFileSync(fullListFile, fullListContent, 'utf8')

const finalOut = path.join(DEMO_DIR, 'hearth_promo_demo.mp4')
const finalCmd = `ffmpeg -y -f concat -safe 0 -i "${fullListFile}" -c copy "${finalOut}"`
execSync(finalCmd, { stdio: 'inherit' })

console.log(`\n🎉 PROMO DEMO VIDEO COMPLETED: ${finalOut}`)
