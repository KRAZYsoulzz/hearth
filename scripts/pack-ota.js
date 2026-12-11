import fs from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import zlib from 'node:zlib'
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
current.bundleUrl = `https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/public/app-updates/dist.zip?v=${encodeURIComponent(current.version)}`
current.releasedAt = new Date().toISOString().split('T')[0]

console.log(`Building web dist for v${current.version}...`)
execSync('npm run build', { stdio: 'inherit' })

// Replace sw.js in dist with a self-unregistering service worker before packaging OTA zip so
// any previously installed PWA service worker in the Android WebView unregisters itself and
// clears its CacheStorage instead of serving a stale index.html across OTA reloads.
const selfUnregisterSw = `self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((client) => client.navigate(client.url)))
  );
});
`
fs.writeFileSync(path.resolve('dist', 'sw.js'), selfUnregisterSw, 'utf8')
for (const entry of fs.readdirSync(path.resolve('dist'))) {
  if (/^workbox-.*\.js$/.test(entry)) {
    fs.unlinkSync(path.resolve('dist', entry))
  }
}

console.log('Packaging dist into updates/dist.zip with POSIX forward slashes...')
const zipPath = path.join(updatesDir, 'dist.zip')
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath)
}

const crcTable = new Uint32Array(256)
for (let i = 0; i < 256; i++) {
  let c = i
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
  crcTable[i] = c >>> 0
}
function crc32(buf) {
  let crc = 0xFFFFFFFF
  for (let i = 0; i < buf.length; i++) {
    crc = crcTable[(crc ^ buf[i]) & 0xFF] ^ (crc >>> 8)
  }
  return (crc ^ 0xFFFFFFFF) >>> 0
}

function walkDir(dir, baseDir = dir) {
  let results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results = results.concat(walkDir(full, baseDir))
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).split(path.sep).join('/')
      results.push({ full, rel })
    }
  }
  return results
}

const files = walkDir(path.resolve('dist'))
const localParts = []
const centralParts = []
let offset = 0

for (const file of files) {
  const nameBuf = Buffer.from(file.rel, 'utf8')
  const rawData = fs.readFileSync(file.full)
  const crc = crc32(rawData)
  const compressed = zlib.deflateRawSync(rawData, { level: 6 })

  const localHeader = Buffer.alloc(30 + nameBuf.length)
  localHeader.writeUInt32LE(0x04034b50, 0)
  localHeader.writeUInt16LE(20, 4)
  localHeader.writeUInt16LE(0, 6)
  localHeader.writeUInt16LE(8, 8)
  localHeader.writeUInt16LE(0, 10)
  localHeader.writeUInt16LE(0, 12)
  localHeader.writeUInt32LE(crc, 14)
  localHeader.writeUInt32LE(compressed.length, 18)
  localHeader.writeUInt32LE(rawData.length, 22)
  localHeader.writeUInt16LE(nameBuf.length, 26)
  localHeader.writeUInt16LE(0, 28)
  nameBuf.copy(localHeader, 30)

  localParts.push(localHeader, compressed)

  const centralHeader = Buffer.alloc(46 + nameBuf.length)
  centralHeader.writeUInt32LE(0x02014b50, 0)
  centralHeader.writeUInt16LE(20, 4)
  centralHeader.writeUInt16LE(20, 6)
  centralHeader.writeUInt16LE(0, 8)
  centralHeader.writeUInt16LE(8, 10)
  centralHeader.writeUInt16LE(0, 12)
  centralHeader.writeUInt16LE(0, 14)
  centralHeader.writeUInt32LE(crc, 16)
  centralHeader.writeUInt32LE(compressed.length, 20)
  centralHeader.writeUInt32LE(rawData.length, 24)
  centralHeader.writeUInt16LE(nameBuf.length, 28)
  centralHeader.writeUInt16LE(0, 30)
  centralHeader.writeUInt16LE(0, 32)
  centralHeader.writeUInt16LE(0, 34)
  centralHeader.writeUInt16LE(0, 36)
  centralHeader.writeUInt32LE(0, 38)
  centralHeader.writeUInt32LE(offset, 42)
  nameBuf.copy(centralHeader, 46)

  centralParts.push(centralHeader)
  offset += localHeader.length + compressed.length
}

const centralSize = centralParts.reduce((a, b) => a + b.length, 0)
const eocd = Buffer.alloc(22)
eocd.writeUInt32LE(0x06054b50, 0)
eocd.writeUInt16LE(0, 4)
eocd.writeUInt16LE(0, 6)
eocd.writeUInt16LE(files.length, 8)
eocd.writeUInt16LE(files.length, 10)
eocd.writeUInt32LE(centralSize, 12)
eocd.writeUInt32LE(offset, 16)
eocd.writeUInt16LE(0, 20)

const zipBuf = Buffer.concat([...localParts, ...centralParts, eocd])
fs.writeFileSync(zipPath, zipBuf)
current.checksum = crypto.createHash('sha256').update(zipBuf).digest('hex')

fs.writeFileSync(versionPath, JSON.stringify(current, null, 2) + '\n', 'utf8')
console.log(`\n✓ OTA bundle v${current.version} successfully created at updates/dist.zip!`)
console.log(`  SHA-256 Checksum: ${current.checksum}`)
console.log(`✓ Updated ${versionPath}`)

// Auto-upload to Supabase Storage (prefers dedicated ota-publish Edge Function via HEARTH_OTA_SECRET)
const OTA_SECRET = process.env.HEARTH_OTA_SECRET
const SUPABASE_KEY = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY
async function uploadToSupabase() {
  console.log('\nUploading to public Supabase Storage (app-updates)...')
  if (!OTA_SECRET && !SUPABASE_KEY) {
    console.error('Missing HEARTH_OTA_SECRET (or SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY)')
    process.exit(1)
  }
  try {
    const upload = async (filename, contentType, filePath) => {
      const buf = fs.readFileSync(filePath)
      const res = OTA_SECRET
        ? await fetch(
            `https://esptevwgjgfvwdxwesgs.supabase.co/functions/v1/ota-publish?path=${encodeURIComponent(filename)}`,
            {
              method: 'POST',
              headers: {
                'x-ota-secret': OTA_SECRET,
                'Content-Type': contentType,
              },
              body: buf,
            }
          )
        : await fetch(`https://esptevwgjgfvwdxwesgs.supabase.co/storage/v1/object/app-updates/${filename}`, {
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
        throw new Error(`Upload ${filename} failed (${res.status}): ${await res.text()}`)
      }
      console.log(`  ✓ Uploaded ${filename} (${(buf.length / 1024 / 1024).toFixed(2)} MB)`)
    }
    await upload('version.json', 'application/json', versionPath)
    await upload('dist.zip', 'application/zip', zipPath)
    console.log('✓ OTA files published live to Supabase Storage!')
  } catch (err) {
    console.error('  Supabase upload error:', err.message)
    process.exit(1)
  }
}

await uploadToSupabase()
console.log(`\nTo push git: git add updates/ src/ && git commit -m "OTA release v${current.version}" && git push origin main`)
