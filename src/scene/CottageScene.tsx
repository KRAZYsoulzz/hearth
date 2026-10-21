import { Component, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { Face } from '../components/Face.tsx'
import type { Chore, ChoreInstance, Person } from '../types.ts'

type SceneProps = {
  people: Person[]
  chores: Chore[]
  instances: ChoreInstance[]
  showCharms: boolean
  showTable: boolean
  mealTitle: string | null
  showMailbox: boolean
  reminderCount: number
  doneCount: number
  cheer: number
  onCycle: (instanceId: string) => void
}

const IMAGE_W = 2560
const IMAGE_H = 1440
const IMAGE_ASPECT = IMAGE_W / IMAGE_H
// Rug sits in the lower middle of the painting. Feet land on the near half of it.
const FEET = 0.76
const GAGE_HEIGHT = 0.46

const FULL_BODY: Record<string, { src: string; inches: number; aspect: number }> = {
  man: { src: '/avatars/man-full.png', inches: 71, aspect: 320 / 980 },
  woman: { src: '/avatars/woman-full.png', inches: 64, aspect: 258 / 910 },
  boy: { src: '/avatars/boy-full.png', inches: 50, aspect: 376 / 950 },
  girl: { src: '/avatars/girl-full.png', inches: 48, aspect: 263 / 680 },
  bear: { src: '/avatars/bear-full.png', inches: 46, aspect: 647 / 918 },
  dog: { src: '/avatars/dog-full.png', inches: 36, aspect: 687 / 862 },
  cat: { src: '/avatars/cat-full.png', inches: 30, aspect: 699 / 843 },
  bunny: { src: '/avatars/bunny-full.png', inches: 28, aspect: 647 / 863 },
  gage: { src: '/avatars/gage-full.png', inches: 71, aspect: 320 / 980 },
  alexa: { src: '/avatars/alexa-full.png', inches: 64, aspect: 258 / 910 },
  lilah: { src: '/avatars/lilah-full.png', inches: 48, aspect: 263 / 680 },
  sun: { src: '/avatars/man-full.png', inches: 71, aspect: 320 / 980 },
  flower: { src: '/avatars/woman-full.png', inches: 64, aspect: 258 / 910 },
  star: { src: '/avatars/girl-full.png', inches: 48, aspect: 263 / 680 },
  sprout: { src: '/avatars/boy-full.png', inches: 50, aspect: 376 / 950 },
}

export function CottageScene(props: SceneProps) {
  return (
    <SceneBoundary>
      <CottageBackdrop {...props} />
    </SceneBoundary>
  )
}

function CottageBackdrop({ people, instances, cheer }: SceneProps) {
  const root = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState({ left: 0, top: 0, width: 0, height: 0 })
  const reduced = reducedMotion()
  useLayoutEffect(() => {
    const el = root.current
    if (!el) return
    const fit = () => {
      const width = el.clientWidth
      const height = el.clientHeight
      if (!width || !height) return
      if (width / height > IMAGE_ASPECT) {
        const nextHeight = width / IMAGE_ASPECT
        setFrame({ left: 0, top: (height - nextHeight) / 2, width, height: nextHeight })
      } else {
        const nextWidth = height * IMAGE_ASPECT
        setFrame({ left: (width - nextWidth) / 2, top: 0, width: nextWidth, height })
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  const cast = people.slice(0, 8).map((person, index) => {
    const body = FULL_BODY[person.avatar]
    const height = GAGE_HEIGHT * ((body?.inches ?? 64) / 71)
    const aspect = body?.aspect ?? 0.72
    const width = (height * aspect) / IMAGE_ASPECT
    const busy = instances.some((item) => item.status === 'in_progress' && (item.assigneeIds.includes(person.id) || item.assigneeIds.length === 0))
    return { person, body, height, width, index, busy }
  })
  const gap = cast.length > 1 ? 0.014 : 0
  const total = cast.reduce((sum, person) => sum + person.width, 0) + gap * Math.max(0, cast.length - 1)
  let cursor = 0.5 - total / 2
  const placed = cast.map((person) => {
    const left = cursor
    cursor += person.width + gap
    return { ...person, left }
  })
  return (
    <div ref={root} style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      <style>{SCENE_CSS}</style>
      <div style={{ position: 'absolute', left: frame.left, top: frame.top, width: frame.width, height: frame.height }}>
        <img
          src="/scene/cottage-bg-1280.webp"
          srcSet="/scene/cottage-bg-1280.webp 1280w, /scene/cottage-bg.webp 2560w"
          sizes="100vw"
          alt=""
          width={IMAGE_W}
          height={IMAGE_H}
          draggable={false}
          decoding="async"
          style={{ display: 'block', width: '100%', height: '100%' }}
        />
        {placed.map(({ person, body, height, width, left, index, busy }) => (
          <figure
            key={person.id}
            style={{
              position: 'absolute',
              margin: 0,
              left: `${left * 100}%`,
              top: `${(FEET - height) * 100}%`,
              width: `${width * 100}%`,
              height: `${height * 100}%`,
            }}
          >
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '4%',
                width: '92%',
                top: '100%',
                height: '18%',
                transform: 'translateY(-35%)',
                background: 'radial-gradient(ellipse at center, rgba(48, 24, 10, 0.62) 0%, rgba(48, 24, 10, 0.28) 46%, rgba(48, 24, 10, 0) 74%)',
                pointerEvents: 'none',
              }}
            />
            <Standing person={person} src={body?.src} cheer={cheer} busy={busy} index={index} reduced={reduced} frameHeight={frame.height} height={height} />
          </figure>
        ))}
      </div>
    </div>
  )
}

function Standing({ person, src, cheer, busy, index, reduced, frameHeight, height }: { person: Person; src?: string; cheer: number; busy: boolean; index: number; reduced: boolean; frameHeight: number; height: number }) {
  const hop = useHop(cheer, reduced)
  const motion = reduced ? undefined : hop ? 'cottage-hop' : `cottage-bob${busy ? ' is-busy' : ''}`
  return (
    <div
      className={motion}
      style={{ position: 'absolute', inset: 0, zIndex: 1, animationDelay: `${index * -0.7}s` }}
    >
      {src ? (
        <img src={src} alt="" draggable={false} decoding="async" style={{ display: 'block', width: '100%', height: '100%' }} />
      ) : (
        <Face avatar={person.avatar} color={person.color} size={Math.max(32, Math.round(frameHeight * height))} />
      )}
    </div>
  )
}

function useHop(cheer: number, reduced: boolean) {
  const [hop, setHop] = useState(false)
  const prev = useRef(cheer)
  useEffect(() => {
    if (reduced || prev.current === cheer) return
    prev.current = cheer
    setHop(true)
    const timer = window.setTimeout(() => setHop(false), 850)
    return () => window.clearTimeout(timer)
  }, [cheer, reduced])
  return hop
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

const SCENE_CSS = `
.cottage-bob { animation: cottage-bob 4.4s ease-in-out infinite; }
.cottage-bob.is-busy { animation-duration: 2.4s; }
.cottage-hop { animation: cottage-hop 0.85s ease-in-out; }
@keyframes cottage-bob {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3%); }
}
@keyframes cottage-hop {
  0%, 100% { transform: translateY(0); }
  18% { transform: translateY(-11%); }
  36% { transform: translateY(0); }
  54% { transform: translateY(-6%); }
  72% { transform: translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .cottage-bob, .cottage-hop { animation: none; }
}
`

class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }
  render() {
    if (this.state.failed) return <CottageFallback />
    return this.props.children
  }
}

function CottageFallback() {
  return <div className="fallback">The little house is resting. Everything below still works.</div>
}
