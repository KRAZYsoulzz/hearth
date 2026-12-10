import { execSync } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'

const AUDIO_DIR = path.resolve('demo/audio')
const VOICE = 'en-US-BrianMultilingualNeural'

const SCRIPT_SECTIONS = [
  {
    id: 'sec1_intro',
    text: 'Meet Hearth. The cozy, all-in-one household app that brings your family together in one warm little home.'
  },
  {
    id: 'sec2_today',
    text: 'Start your morning with a living cottage that tracks your day at a glance. See who is home, what chores are due, and what is cooking for dinner.'
  },
  {
    id: 'sec3_chores',
    text: 'Chores become playful and rewarding. As your family checks off tasks, your cottage comes alive with cheerful celebrations.'
  },
  {
    id: 'sec4_meals',
    text: 'Never wonder what is for dinner again. Plan meals seamlessly across the week, with recipes that everyone loves.'
  },
  {
    id: 'sec5_recipes',
    text: 'Our AI assistant, House Pip, transforms complex recipes into clear, bite-sized step cards tailored to your family kitchen.'
  },
  {
    id: 'sec6_week',
    text: 'Keep everyone synced with the full weekly board, complete with direct calendar sync to import events effortlessly.'
  },
  {
    id: 'sec7_inbox',
    text: 'And with your built-in Household Chat, House Pip helps automate your life—answering questions, organizing groceries, and managing your busy week.'
  },
  {
    id: 'sec8_family',
    text: 'Hearth. Bringing peace of mind and magic to your everyday home.'
  }
]

for (const sec of SCRIPT_SECTIONS) {
  const outFile = path.join(AUDIO_DIR, `${sec.id}.mp3`)
  console.log(`Generating speech for: ${sec.id}...`)
  // escape double quotes
  const safeText = sec.text.replace(/"/g, '\\"')
  execSync(`edge-tts --voice ${VOICE} --text "${safeText}" --write-media "${outFile}"`, { stdio: 'inherit' })
  console.log(`✓ Created ${sec.id}.mp3`)
}

console.log('All voiceover tracks generated successfully!')
