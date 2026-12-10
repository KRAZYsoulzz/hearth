import type { AvatarId } from '../types.ts'
import { useHouseholdMediaUrl } from '../lib/useHouseholdMedia.ts'

export type FaceId = AvatarId | 'pip' | 'hearth'

type FacePerson = { avatar: AvatarId; color: string; avatarPhotoPath?: string | null }

const PORTRAIT_IMG: Partial<Record<FaceId, string>> = {
  man: '/avatars/man.webp',
  woman: '/avatars/woman.webp',
  boy: '/avatars/boy.webp',
  girl: '/avatars/girl.webp',
  bear: '/avatars/bear.webp',
  dog: '/avatars/dog.webp',
  cat: '/avatars/cat.webp',
  bunny: '/avatars/bunny.webp',
  gage: '/avatars/man.webp',
  alexa: '/avatars/woman.webp',
  lilah: '/avatars/girl.webp',
  sun: '/avatars/man.webp',
  flower: '/avatars/woman.webp',
  star: '/avatars/girl.webp',
  sprout: '/avatars/boy.webp',
  katie: '/avatars/katie.webp',
  pop: '/avatars/pop.webp',
  lolly: '/avatars/lolly.webp',
  granny: '/avatars/granny.webp',
  elby: '/avatars/elby.webp',
  bart: '/avatars/bart.webp',
  sassy: '/avatars/sassy.webp',
}

const SKIN: Record<FaceId, string> = {
  man: '#e0c2a0',
  woman: '#f4d0bc',
  boy: '#e0c2a0',
  girl: '#f7d5c4',
  dog: '#f0c8b0',
  bunny: '#f0c8b0',
  gage: '#e0c2a0',
  alexa: '#f4d0bc',
  lilah: '#f7d5c4',
  bear: '#f0c8b0',
  cat: '#f0c8b0',
  star: '#f0c8b0',
  flower: '#f0c8b0',
  sun: '#f0c8b0',
  sprout: '#f0c8b0',
  katie: '#f7d5c4',
  pop: '#e0c2a0',
  lolly: '#f4d0bc',
  granny: '#f4d0bc',
  elby: '#f0c8b0',
  bart: '#f0c8b0',
  sassy: '#f0c8b0',
  pip: '#e8895a',
  hearth: '#e7c3a4',
}

const IRIS: Record<FaceId, string> = {
  man: '#6f5834',
  woman: '#5c3a28',
  boy: '#6f5834',
  girl: '#8d5a32',
  dog: '#5c4034',
  bunny: '#5c4034',
  gage: '#6f5834',
  alexa: '#5c3a28',
  lilah: '#8d5a32',
  bear: '#5c4034',
  cat: '#5c4034',
  star: '#5c4034',
  flower: '#5c4034',
  sun: '#5c4034',
  sprout: '#5c4034',
  katie: '#5c4034',
  pop: '#5c4034',
  lolly: '#5c4034',
  granny: '#5c4034',
  elby: '#5c4034',
  bart: '#5c4034',
  sassy: '#5c4034',
  pip: '#5a3a32',
  hearth: '#5a3a32',
}

export function PersonMark({ person, size = 28, bob = false }: { person?: FacePerson | null; size?: number; bob?: boolean }) {
  if (!person) return <Face avatar="hearth" color="#e7c3a4" size={size} bob={bob} />
  return <Face avatar={person.avatar} color={person.color} photoPath={person.avatarPhotoPath} size={size} bob={bob} />
}

export function Face({ avatar, color, photoPath, size = 28, bob = false }: { avatar: FaceId; color: string; photoPath?: string | null; size?: number; bob?: boolean }) {
  const phase = phaseOf(avatar + color)
  const customUrl = useHouseholdMediaUrl(photoPath)
  const pngSrc = customUrl || PORTRAIT_IMG[avatar]
  const isCustomPhoto = Boolean(customUrl)
  return (
    <span className={bob ? 'face-bob' : 'face-still'} aria-hidden="true">
      {pngSrc ? (
        <img
          className="face"
          src={pngSrc}
          alt=""
          width={size}
          height={size}
          loading="eager"
          decoding="async"
          draggable={false}
          style={{
            width: size,
            height: size,
            objectFit: isCustomPhoto ? 'cover' : 'contain',
            display: 'block',
            borderRadius: '50%',
          }}
        />
      ) : (
        <svg className="face" width={size} height={size} viewBox="0 0 64 64">
          {avatar === 'pip' && <Pip phase={phase} />}
          {avatar === 'hearth' && <HearthMark color={color} />}
          {avatar !== 'pip' && avatar !== 'hearth' && (
            <PersonBust avatar={avatar} shirt={color} phase={phase} />
          )}
        </svg>
      )}
    </span>
  )
}

function PersonBust({ avatar, shirt, phase }: { avatar: AvatarId; shirt: string; phase: number }) {
  const kid = avatar === 'lilah'
  const skin = SKIN[avatar]
  const iris = IRIS[avatar]
  return (
    <g transform={kid ? 'translate(32 36) scale(0.86) translate(-32 -32)' : undefined}>
      {avatar === 'alexa' && <AlexaHairBack />}
      {avatar === 'lilah' && <LilahHairBack />}
      {avatar === 'sun' && <SunRays />}
      <path fill={shirt} d="M6 64c1.5-14 11-20 26-20s24.5 6 26 20z" />
      <path fill={skin} d="M26.5 45c.3-5 2.2-8 5.5-8s5.2 3 5.5 8z" />
      {(avatar === 'bear' || avatar === 'cat') && <AnimalEars avatar={avatar} />}
      {avatar === 'gage' && <GageHairBack />}
      {avatar !== 'gage' && avatar !== 'alexa' && avatar !== 'lilah' && <ShortHairBack />}
      <ellipse cx="17.2" cy="31" rx="2.5" ry="3.4" fill={skin} />
      <ellipse cx="46.8" cy="31" rx="2.5" ry="3.4" fill={skin} />
      {avatar === 'gage' && <Studs />}
      <ellipse cx="32" cy="30.5" rx={kid ? 13.4 : 13} ry={kid ? 13.6 : 14.6} fill={skin} />
      {avatar === 'gage' && <GageHairFront />}
      {avatar === 'alexa' && <AlexaHairFront />}
      {avatar === 'lilah' && <LilahHairFront shirt={shirt} />}
      {avatar !== 'gage' && avatar !== 'alexa' && avatar !== 'lilah' && <ShortHairFront />}
      <Brows avatar={avatar} />
      <g className={`face-eyes d${phase}`}>
        <MiiEye cx={25.4} cy={30.4} iris={iris} r={kid ? 3.35 : 2.85} />
        <MiiEye cx={38.6} cy={30.4} iris={iris} r={kid ? 3.35 : 2.85} />
      </g>
      <path d="M32 33.2v2.8" stroke={avatar === 'gage' ? '#c4a07c' : '#d09a84'} strokeWidth="1.25" strokeLinecap="round" />
      {avatar === 'alexa' && <Freckles />}
      {avatar === 'alexa' && <circle cx="33.7" cy="36.2" r="0.55" fill="#c2b39a" />}
      {avatar === 'gage' && <GageBeard />}
      {avatar === 'lilah' ? (
        <path d="M24.5 36.2c2.2 4.6 5 6.2 7.5 6.2s5.3-1.6 7.5-6.2" fill="#c45d58" />
      ) : (
        <path d={avatar === 'alexa' ? 'M27 37.6c1.6 2 3.2 2.6 5 2.6s3.4-.6 5-2.6' : 'M28.4 37.2c1.1 1.2 2.3 1.6 3.6 1.6s2.5-.4 3.6-1.6'} stroke="#b85c56" strokeWidth="1.25" fill="none" strokeLinecap="round" />
      )}
      {avatar === 'star' && <polygon points="32,8 33.2,11.4 36.8,11.4 33.9,13.5 35,16.8 32,14.8 29,16.8 30.1,13.5 27.2,11.4 30.8,11.4" fill="#e2b043" />}
      {avatar === 'flower' && <FlowerClip />}
      {avatar === 'sprout' && <SproutClip />}
    </g>
  )
}

function MiiEye({ cx, cy, iris, r }: { cx: number; cy: number; iris: string; r: number }) {
  return (
    <g>
      <ellipse cx={cx} cy={cy} rx={r * 0.78} ry={r * 0.9} fill={iris} />
      <circle cx={cx} cy={cy + r * 0.06} r={r * 0.34} fill="#2c1c14" />
      <circle cx={cx + r * 0.22} cy={cy - r * 0.28} r={r * 0.14} fill="#fff" />
    </g>
  )
}

function Brows({ avatar }: { avatar: AvatarId }) {
  const color = avatar === 'lilah' ? '#c98450' : avatar === 'alexa' ? '#5e3228' : avatar === 'gage' ? '#3a2a22' : '#5c4034'
  const lift = avatar === 'lilah' ? 0.6 : 0
  return (
    <g fill="none" stroke={color} strokeWidth="1.35" strokeLinecap="round">
      <path d={`M22 ${25.6 - lift}c2-1.5 4.6-1.7 6.8-.3`} />
      <path d={`M35.2 ${25.3 - lift}c2.2-1.4 4.8-1.2 6.8.3`} />
    </g>
  )
}

function GageHairBack() {
  return (
    <g>
      <path fill="#3a2a22" d="M18 26C17 12 22 6 32 5s15 7 14 21c-2-9-7-13-14-13s-12 4-14 13z" />
      <path fill="#5a4538" d="M16.2 24c-.2 6 .8 9 2.6 10.2 1.1-4.6 2.4-7.4 4.4-8.6-2.2-.8-4.8-1.2-7-1.6z" />
      <path fill="#5a4538" d="M47.8 24c.2 6-.8 9-2.6 10.2-1.1-4.6-2.4-7.4-4.4-8.6 2.2-.8 4.8-1.2 7-1.6z" />
    </g>
  )
}

function GageHairFront() {
  return <path fill="#3a2a22" d="M20 24.5c1.4-8 6.2-12 12-12s10.6 4 12 12c-3-4.6-7-6.4-12-6.4s-9 1.8-12 6.4z" />
}

function Studs() {
  return (
    <g>
      <circle cx="15.6" cy="31.4" r="0.9" fill="#f4f1ec" stroke="#c9c3bb" strokeWidth="0.35" />
      <circle cx="48.4" cy="31.4" r="0.9" fill="#f4f1ec" stroke="#c9c3bb" strokeWidth="0.35" />
    </g>
  )
}

function GageBeard() {
  return (
    <g>
      <path fill="#8d4e38" d="M21.2 35c.6 8.2 4.8 12.6 10.8 12.6s10.2-4.4 10.8-12.6c-2.6 3.4-6.2 5.2-10.8 5.2s-8.2-1.8-10.8-5.2z" />
      <path fill="#8d4e38" d="M25.2 35.4c1.8 1.5 4 2.1 6.8 2.1s5-.6 6.8-2.1c-1.8 1-4 1.4-6.8 1.4s-5-.4-6.8-1.4z" />
    </g>
  )
}

function AlexaHairBack() {
  return (
    <g>
      <ellipse cx="11" cy="34" rx="8" ry="16" fill="#7a4030" />
      <ellipse cx="53" cy="34" rx="8" ry="16" fill="#7a4030" />
      <ellipse cx="13" cy="50" rx="7" ry="10" fill="#8b4e3c" />
      <ellipse cx="51" cy="50" rx="7" ry="10" fill="#8b4e3c" />
      <ellipse cx="16" cy="58" rx="5.5" ry="6" fill="#623628" />
      <ellipse cx="48" cy="58" rx="5.5" ry="6" fill="#623628" />
      <circle cx="13" cy="26" r="5.2" fill="#7a4030" />
      <circle cx="51" cy="26" r="5.2" fill="#7a4030" />
      <ellipse cx="32" cy="9" rx="7" ry="4.2" fill="#623628" />
    </g>
  )
}

function AlexaHairFront() {
  return (
    <g>
      <ellipse cx="24" cy="18" rx="6" ry="4.2" fill="#7a4030" />
      <ellipse cx="33" cy="16.2" rx="7" ry="4.6" fill="#6d382a" />
      <ellipse cx="41" cy="18.4" rx="5.4" ry="3.8" fill="#7a4030" />
      <circle cx="19.5" cy="28" r="3.3" fill="#7a4030" />
      <circle cx="44.5" cy="28" r="3.3" fill="#7a4030" />
      <ellipse cx="32" cy="11" rx="3.2" ry="2.2" fill="#8b4e3c" />
    </g>
  )
}

function Freckles() {
  return (
    <g fill="#d29778">
      <circle cx="21.6" cy="33.2" r="0.55" />
      <circle cx="23.4" cy="34.8" r="0.4" />
      <circle cx="20.6" cy="35" r="0.35" />
      <circle cx="42.4" cy="33.2" r="0.55" />
      <circle cx="40.6" cy="34.8" r="0.4" />
      <circle cx="43.4" cy="35" r="0.35" />
    </g>
  )
}

function LilahHairBack() {
  return (
    <path
      fill="#e2a56c"
      d="M18 58c-2-8-6-10-8-20 0-8 4-16 10-22 2-8 8-12 16-12 10 0 16 8 16 18 4 8 8 16 6 28-1 6-4 10-8 10-2-8-2-16-6-22-2 8-2 16-4 24-2 2-6 2-8 0-2-6-4-14-6-22-2 8-4 16-8 18z"
    />
  )
}

function LilahHairFront({ shirt }: { shirt: string }) {
  return (
    <g>
      <path fill="#e8b278" d="M22 24c2-9 8-14 16-13 5 1 9 5 10 11-8-6-16-6-22-1-2 2-4 3-4 3z" />
      <path d="M28 12c1 6 0 8-1 9" stroke="#f8e0c4" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <path fill="#d49258" d="M16 36c1 10 0 16 2 22h5c-1-8 1-14 0-22-1-4-5-5-7 0z" />
      <path fill="#d49258" d="M43 34c1 12 2 18 4 24h5c-1-8-1-16-2-24-1-4-5-5-7 0z" />
      <g transform="translate(26 13)">
        <ellipse cx="-1.8" cy="0" rx="2" ry="1.15" fill={shirt} />
        <ellipse cx="1.8" cy="0" rx="2" ry="1.15" fill={shirt} />
        <circle r="0.7" fill="#fff8ef" />
      </g>
    </g>
  )
}

function ShortHairBack() {
  return <path fill="#5c4034" d="M18 26C17 14 22 8 32 7s15 7 14 19c-2-8-7-12-14-12s-12 4-14 12z" />
}

function ShortHairFront() {
  return <path fill="#5c4034" d="M20 24c1.6-7 6-11 12-11s10.4 4 12 11c-3-4-7-6-12-6s-9 2-12 6z" />
}

function AnimalEars({ avatar }: { avatar: 'bear' | 'cat' }) {
  if (avatar === 'bear') {
    return (
      <g>
        <circle cx="18" cy="14" r="5.2" fill="#6b4a32" />
        <circle cx="46" cy="14" r="5.2" fill="#6b4a32" />
        <circle cx="18" cy="14" r="2.6" fill="#f0b8c0" />
        <circle cx="46" cy="14" r="2.6" fill="#f0b8c0" />
      </g>
    )
  }
  return (
    <g>
      <polygon points="16,24 20,8 28,22" fill="#c9845a" />
      <polygon points="36,22 44,8 48,24" fill="#c9845a" />
      <polygon points="19,22 21,13 25,21" fill="#f0b8c0" />
      <polygon points="39,21 43,13 45,22" fill="#f0b8c0" />
    </g>
  )
}

function SunRays() {
  return (
    <g>
      {[-60, -30, 0, 30, 60].map((angle) => (
        <rect key={angle} x="30.6" y="2" width="2.8" height="7" rx="1.4" fill="#ffcf70" transform={`rotate(${angle} 32 30)`} />
      ))}
    </g>
  )
}

function FlowerClip() {
  return (
    <g>
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = (deg * Math.PI) / 180
        return <circle key={deg} cx={32 + Math.cos(rad) * 3.4} cy={12 + Math.sin(rad) * 3.4} r="2.1" fill="#f4a3c2" />
      })}
      <circle cx="32" cy="12" r="1.5" fill="#e2b043" />
    </g>
  )
}

function SproutClip() {
  return (
    <g>
      <ellipse cx="28" cy="11" rx="5" ry="2.6" fill="#5e9e86" transform="rotate(-30 28 11)" />
      <ellipse cx="36" cy="10" rx="5" ry="2.6" fill="#7dae6e" transform="rotate(28 36 10)" />
    </g>
  )
}

function Pip({ phase }: { phase: number }) {
  return (
    <g>
      <ellipse cx="32" cy="18" rx="12" ry="7" fill="#fff" />
      <path d="M22 16h20v6H22z" fill="#fff" />
      <rect x="20" y="21" width="24" height="4.5" rx="2" fill="#f6efe6" stroke="#f0ddcc" />
      <circle cx="32" cy="40" r="14" fill="#e8895a" />
      <g className={`face-eyes d${phase}`}>
        <circle cx="27" cy="39" r="1.7" fill="#5a3a32" />
        <circle cx="37" cy="39" r="1.7" fill="#5a3a32" />
      </g>
      <path d="M28 44c1.3 1.5 2.6 2 4 2s2.7-.5 4-2" stroke="#5a3a32" strokeWidth="1.3" fill="none" strokeLinecap="round" />
    </g>
  )
}

function HearthMark({ color }: { color: string }) {
  return (
    <g>
      <path d="M32 8 54 28h-6v24H16V28h-6z" fill={color} />
      <rect x="28" y="36" width="8" height="16" rx="1" fill="#fff8ef" />
    </g>
  )
}

function phaseOf(text: string): number {
  let n = 0
  for (let i = 0; i < text.length; i += 1) n = (n + text.charCodeAt(i)) % 4
  return n
}
