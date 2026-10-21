import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export function RecipeQR({ recipeId, size = 64 }: { recipeId: string; size?: number }) {
  const [dataUrl, setDataUrl] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    const url = `https://hilltophearth.netlify.app/#recipes/${recipeId}`
    QRCode.toDataURL(url, {
      margin: 1,
      width: size * 2,
      color: { dark: '#3c2a22', light: '#ffffff' },
    })
      .then((res) => {
        if (active) setDataUrl(res)
      })
      .catch((err) => {
        console.error('Failed to generate QR code', err)
      })

    return () => {
      active = false
    }
  }, [recipeId, size])

  if (!dataUrl) {
    return <span className="display-qr-placeholder" style={{ width: size, height: size }} />
  }

  return (
    <img
      src={dataUrl}
      alt="Recipe QR code"
      className="display-qr-img"
      style={{ width: size, height: size }}
    />
  )
}
