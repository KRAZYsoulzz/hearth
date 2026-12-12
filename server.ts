import express from 'express'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer as createViteServer } from 'vite'
import { createAssistantHandler } from './netlify/lib/assistant.mjs'
import { createInstacartHandler } from './netlify/lib/instacart.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 3000)

function toExpressRoute(webHandler: (request: Request) => Promise<Response>) {
  return async (req: express.Request, res: express.Response) => {
    try {
      const origin = `${req.protocol}://${req.get('host') ?? `localhost:${PORT}`}`
      const fullUrl = `${origin}${req.originalUrl}`
      const headers = new Headers()
      for (const [key, value] of Object.entries(req.headers)) {
        if (typeof value === 'string') headers.set(key, value)
        else if (Array.isArray(value)) headers.set(key, value.join(', '))
      }
      const webReq = new Request(fullUrl, {
        method: req.method,
        headers,
        body: req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS'
          ? undefined
          : JSON.stringify(req.body ?? {}),
      })
      const webRes = await webHandler(webReq)
      res.status(webRes.status)
      webRes.headers.forEach((value, key) => {
        res.setHeader(key, value)
      })
      const text = await webRes.text()
      res.send(text)
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Server route failed.',
      })
    }
  }
}

async function startServer() {
  const app = express()
  app.set('trust proxy', 1)
  app.use(express.json({ limit: '8mb' }))

  const assistantRoute = toExpressRoute(createAssistantHandler())
  const instacartRoute = toExpressRoute(createInstacartHandler())

  app.all('/api/assistant', assistantRoute)
  app.all('/.netlify/functions/assistant', assistantRoute)
  app.all('/api/instacart', instacartRoute)
  app.all('/.netlify/functions/instacart', instacartRoute)

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist')
    app.use(express.static(distDir))
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'))
    })
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    })
    app.use(vite.middlewares)
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hearth server running on http://0.0.0.0:${PORT}`)
  })
}

void startServer()
