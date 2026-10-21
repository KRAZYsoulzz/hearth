import fs from 'node:fs'
import path from 'node:path'
import { execSync } from 'node:child_process'

const newVersion = process.argv[2]
const notes = process.argv[3] || 'Over-the-air update'

const updatesDir = path.resolve('updates')
if (!fs.existsSync(updatesDir)) {
  fs.mkdirSync(updatesDir, { recursive: true })
}

const versionPath = path.join(updatesDir, 'version.json')
let current = {
  version: '1.0.1',
  bundleUrl: 'https://raw.githubusercontent.com/KRAZYsoulzz/hearth/main/updates/dist.zip',
  releaseNotes: 'Initial release with OTA support',
  minNativeVersion: '1.0.1',
  releasedAt: new Date().toISOString().split('T')[0],
}

if (fs.existsSync(versionPath)) {
  try {
    current = JSON.parse(fs.readFileSync(versionPath, 'utf8'))
  } catch {}
}

if (newVersion) {
  current.version = newVersion
}
if (notes) {
  current.releaseNotes = notes
}
current.releasedAt = new Date().toISOString().split('T')[0]

console.log(`Building web dist for v${current.version}...`)
execSync('npm run build', { stdio: 'inherit' })

console.log('Packaging dist into updates/dist.zip...')
const zipPath = path.join(updatesDir, 'dist.zip')
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath)
}

if (process.platform === 'win32') {
  execSync(`powershell -NoProfile -Command "Compress-Archive -Path dist\\* -DestinationPath updates\\dist.zip -Force"`, { stdio: 'inherit' })
} else {
  execSync('cd dist && zip -r ../updates/dist.zip .', { stdio: 'inherit' })
}

fs.writeFileSync(versionPath, JSON.stringify(current, null, 2) + '\n', 'utf8')
console.log(`\n✓ OTA bundle v${current.version} successfully created at updates/dist.zip!`)
console.log(`✓ Updated ${versionPath}`)
console.log(`\nTo publish: git add updates/ && git commit -m "OTA release v${current.version}" && git push origin main`)
