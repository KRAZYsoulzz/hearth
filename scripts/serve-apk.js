import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const PORT = 8080
const apkPath = path.resolve('hearth.apk')

if (!fs.existsSync(apkPath)) {
  console.error('Error: hearth.apk not found in project root. Run "npm run build:apk" first.')
  process.exit(1)
}

function getLocalIp() {
  const interfaces = os.networkInterfaces()
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === 'IPv4' && !iface.internal && !iface.address.startsWith('169.254')) {
        return iface.address
      }
    }
  }
  return 'localhost'
}

const localIp = getLocalIp()

const server = http.createServer((req, res) => {
  if (req.url === '/hearth.apk' || req.url === '/download' || req.url === '/') {
    const stat = fs.statSync(apkPath)
    res.writeHead(200, {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="hearth.apk"',
      'Content-Length': stat.size,
      'Cache-Control': 'no-cache, no-store, must-revalidate',
    })
    const readStream = fs.createReadStream(apkPath)
    readStream.pipe(res)
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not Found')
  }
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`\n========================================`)
  console.log(`🔥 Hearth APK Direct Download Server`)
  console.log(`========================================`)
  console.log(`To download the APK directly on your phone (no zip, no renaming):`)
  console.log(`Open Chrome on your phone and go to:`)
  console.log(`👉 http://${localIp}:${PORT}/hearth.apk`)
  console.log(`========================================\n`)
})
