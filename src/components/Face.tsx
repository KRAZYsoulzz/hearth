import type { AvatarId } from '../types.ts'

export type FaceId = AvatarId | 'pip' | 'hearth'

type FacePerson = { avatar: AvatarId; color: string }

const HAIR: Record<AvatarId | 'pip' | 'hearth', string> = {
  gage: '#4a342c',
  alexa: '#6b3828',
  lilah: '#e0a56a',
  bear: '#8a5a3c',
  cat: '#c9845a',
  star: '#c9845a',
  flower: '#6b3828',
  sun: '#e2b043',
  sprout: '#3f6e52',
  pip: '#c9845a',
  hearth: '#c48a62',
}

export function PersonMark({ person, size = 28, bob = false }: { person?: FacePerson | null; size?: number; bob?: boolean }) {
  if (!person) return <Face avatar="hearth" color="#e7c3a4" size={size} bob={bob} />
  return <Face avatar={person.avatar} color={person.color} size={size} bob={bob} />
}

export function Face({ avatar, color, size = 28, bob = false }: { avatar: FaceId; color: string; size?: number; bob?: boolean }) {
  const kid = avatar === 'lilah'
  const hair = HAIR[avatar]
  const phase = phaseOf(avatar + color)
  const eye = kid ? 6.6 : 5.5
  const eyeY = kid ? 39 : 38.4
  const left = kid ? 23.4 : 24.4
  const right = 64 - left
  return (
    <span className={bob ? 'face-bob' : 'face-still'} aria-hidden="true">
      <svg className="face" width={size} height={size} viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="30.5" fill="#fffaf4" stroke="#f3e0d2" strokeWidth="1" />
        <BackBits avatar={avatar} color={color} />
        <HairCap hair={hair} />
        <circle cx="32" cy="39" r="14.6" fill="#ffe8d6" />
        <HairFront hair={hair} />
        {avatar === 'lilah' && <Pigtails hair={hair} color={color} />}
        {avatar === 'alexa' && <Bun hair={hair} />}
        <path fill={color} d="M18 49c3-6 25-6 28 0 1.4 6.4-5.4 10.2-14 10.2S16.6 55.4 18 49z" />
        <g className={`face-eyes d${phase}`}>
          <Eye cx={left} cy={eyeY} r={eye} />
          <Eye cx={right} cy={eyeY} r={eye} />
        </g>
        <ellipse cx="18" cy="45" rx={kid ? 3.6 : 3.1} ry="2.2" fill="#f6a8b5" />
        <ellipse cx="46" cy="45" rx={kid ? 3.6 : 3.1} ry="2.2" fill="#f6a8b5" />
        <path d={kid ? 'M26 46.2c1.6 3.2 10.4 3.2 12 0' : 'M27 46.4c1.4 2.8 8.6 2.8 10 0'} stroke="#e08980" strokeWidth="2.6" strokeLinecap="round" fill="none" />
        {avatar === 'gage' && <Glasses left={left} right={right} y={eyeY} r={eye + 1.5} />}
        {avatar === 'lilah' && <Bow color={color} />}
        {avatar === 'pip' && <ChefHat />}
        {avatar === 'star' && <Star />}
        {avatar === 'flower' && <Blossom />}
        {avatar === 'sprout' && <Sprout />}
      </svg>
    </span>
  )
}

function Eye({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <g>
      <circle cx={cx} cy={cy} r={r} fill="#fff" />
      <circle cx={cx + r * 0.08} cy={cy + r * 0.16} r={r * 0.52} fill="#3d2a24" />
      <circle cx={cx + r * 0.34} cy={cy - r * 0.28} r={r * 0.22} fill="#fff" />
    </g>
  )
}

function HairCap({ hair }: { hair: string }) {
  return (
    <g>
      <ellipse cx="32" cy="30" rx="22" ry="16" fill={hair} />
      <ellipse cx="13" cy="40" rx="8" ry="13" fill={hair} />
      <ellipse cx="51" cy="40" rx="8" ry="13" fill={hair} />
    </g>
  )
}

function HairFront({ hair }: { hair: string }) {
  return (
    <g>
      <path fill={hair} d="M16 38c1.4-16 8-20 16-20s14.6 4 16 20c-3.6-7.2-9-8.4-16-8.4S19.6 30.8 16 38z" />
      <ellipse cx="16" cy="42" rx="5.4" ry="11" fill={hair} />
      <ellipse cx="48" cy="42" rx="5.4" ry="11" fill={hair} />
    </g>
  )
}

function Bun({ hair }: { hair: string }) {
  return (
    <g>
      <ellipse cx="32" cy="18" rx="9" ry="4" fill={hair} />
      <circle cx="32" cy="12" r="7.4" fill={hair} />
      <ellipse cx="29.5" cy="10" rx="2.2" ry="1.4" fill="#fff" opacity="0.28" />
    </g>
  )
}

function BackBits({ avatar, color }: { avatar: FaceId; color: string }) {
  if (avatar === 'bear') {
    return (
      <g>
        <circle cx="16" cy="18" r="7" fill={color} />
        <circle cx="48" cy="18" r="7" fill={color} />
        <circle cx="16" cy="18" r="3.4" fill="#f4b8c4" />
        <circle cx="48" cy="18" r="3.4" fill="#f4b8c4" />
      </g>
    )
  }
  if (avatar === 'cat') {
    return (
      <g>
        <polygon points="15,30 21,11 29,27" fill={color} />
        <polygon points="35,27 43,11 49,30" fill={color} />
        <polygon points="18.5,27 21,16 26,25.5" fill="#f4b8c4" />
        <polygon points="38,25.5 43,16 45.5,27" fill="#f4b8c4" />
      </g>
    )
  }
  if (avatar === 'sun') {
    return (
      <g>
        {[-70, -35, 0, 35, 70].map((angle) => (
          <rect key={angle} x="30.4" y="1.5" width="3.2" height="8" rx="1.6" fill="#ffcf70" transform={`rotate(${angle} 32 32)`} />
        ))}
      </g>
    )
  }
  return null
}

function Pigtails({ hair, color }: { hair: string; color: string }) {
  return (
    <g>
      <circle cx="10" cy="46" r="8" fill={hair} />
      <circle cx="54" cy="46" r="8" fill={hair} />
      <circle cx="10" cy="46" r="3.1" fill={color} />
      <circle cx="54" cy="46" r="3.1" fill={color} />
    </g>
  )
}

function Glasses({ left, right, y, r }: { left: number; right: number; y: number; r: number }) {
  return (
    <g fill="none" stroke="#5a4036" strokeWidth="1.5">
      <circle cx={left} cy={y} r={r} />
      <circle cx={right} cy={y} r={r} />
      <path d={`M${left + r} ${y}h${right - left - r * 2}`} />
    </g>
  )
}

function Bow({ color }: { color: string }) {
  return (
    <g transform="translate(54 36)">
      <ellipse cx="-3.6" cy="0" rx="4" ry="2.5" fill={color} />
      <ellipse cx="3.6" cy="0" rx="4" ry="2.5" fill={color} />
      <circle r="1.7" fill="#fff6ea" />
    </g>
  )
}

function ChefHat() {
  return (
    <g>
      <ellipse cx="32" cy="15" rx="11" ry="6.5" fill="#fff" />
      <path d="M23 15h18v5H23z" fill="#fff" />
      <rect x="21" y="19.5" width="22" height="4.5" rx="2" fill="#f6efe6" stroke="#f0ddcc" />
    </g>
  )
}

function Star() {
  return <polygon points="32,5 34.2,11 40.5,11 35.4,14.6 37.4,20.6 32,17 26.6,20.6 28.6,14.6 23.5,11 29.8,11" fill="#e2b043" />
}

function Blossom() {
  return (
    <g>
      {[0, 72, 144, 216, 288].map((deg) => {
        const rad = (deg * Math.PI) / 180
        return <circle key={deg} cx={32 + Math.cos(rad) * 4.6} cy={11 + Math.sin(rad) * 4.6} r="3" fill="#f4a3c2" />
      })}
      <circle cx="32" cy="11" r="2.2" fill="#e2b043" />
    </g>
  )
}

function Sprout() {
  return (
    <g>
      <ellipse cx="28" cy="12" rx="6" ry="3.2" fill="#5e9e86" transform="rotate(-32 28 12)" />
      <ellipse cx="36" cy="11" rx="6" ry="3.2" fill="#7dae6e" transform="rotate(28 36 11)" />
    </g>
  )
}

function phaseOf(text: string): number {
  let n = 0
  for (let i = 0; i < text.length; i += 1) n = (n + text.charCodeAt(i)) % 4
  return n
}
