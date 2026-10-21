import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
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
  bundleUrl: 'https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/public/app-updates/dist.zip',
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
current.bundleUrl = 'https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/public/app-updates/dist.zip'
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

const zipBuf = fs.readFileSync(zipPath)
current.checksum = crypto.createHash('sha256').update(zipBuf).digest('hex')

fs.writeFileSync(versionPath, JSON.stringify(current, null, 2) + '\n', 'utf8')
console.log(`\n✓ OTA bundle v${current.version} successfully created at updates/dist.zip!`)
console.log(`  SHA-256 Checksum: ${current.checksum}`)
console.log(`✓ Updated ${versionPath}`)

// Auto-upload to Supabase Storage
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || 'sb_secret_11ia6KUCTiR7KD6fcr5nHA_ho0FZJzD'
async function uploadToSupabase() {
  console.log('\nUploading to public Supabase Storage (app-updates)...')
  try {
    const upload = async (filename, contentType, filePath) => {
      const buf = fs.readFileSync(filePath)
      const res = await fetch(`https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/app-updates/${filename}`, {
        method: 'POST',
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
        },
        body: buf,
      })
      if (!res.ok) {
        console.warn(`  Upload ${filename} warning (${res.status}):`, await res.text())
      } else {
        console.log(`  ✓ Uploaded ${filename} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`)
      }
    }
    await upload('version.json', 'application/json', versionPath)
    await upload('dist.zip', 'application/zip', zipPath)
    console.log('✓ OTA files published live to Supabase Storage!')
  } catch (err) {
    console.warn('  Supabase upload error:', err.message)
  }
}

await uploadToSupabase()
console.log(`\nTo push git: git add updates/ src/ && git commit -m "OTA release v${current.version}" && git push origin main`)
