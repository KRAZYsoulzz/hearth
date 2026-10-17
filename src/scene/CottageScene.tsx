import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { AdaptiveDpr, Billboard, Float } from '@react-three/drei'
import { CanvasTexture, SRGBColorSpace, TextureLoader, type Group, type Mesh, type MeshStandardMaterial, type Texture } from 'three'
import type { AvatarId, Chore, ChoreInstance, Person, Status } from '../types.ts'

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

export function CottageScene(props: SceneProps) {
  return (
    <SceneBoundary>
      <Canvas
        dpr={[1, 1.25]}
        camera={{ position: [0.08, 1.42, 4.05], fov: 32 }}
        frameloop={reducedMotion() ? 'demand' : 'always'}
        gl={{ antialias: true, alpha: true, stencil: false, failIfMajorPerformanceCaveat: false, preserveDrawingBuffer: true }}
        onCreated={({ camera, gl }) => {
          camera.lookAt(0, 0.74, 0)
          gl.setClearColor(0x000000, 0)
        }}
      >
        <AdaptiveDpr pixelated />
        <Stage {...props} reduced={reducedMotion()} />
      </Canvas>
    </SceneBoundary>
  )
}

function Stage({ people, chores, instances, showCharms, showTable, mealTitle, showMailbox, reminderCount, doneCount, cheer, onCycle, reduced }: SceneProps & { reduced: boolean }) {
  const visible = showCharms ? instances.filter((item) => chores.some((chore) => chore.id === item.choreId)) : []
  return (
    <>
      <hemisphereLight args={['#fff6e8', '#f0c7a4', 1.15]} />
      <ambientLight intensity={0.38} />
      <directionalLight position={[2.6, 5.2, 3.2]} intensity={1.15} color="#fffaf2" />
      <mesh position={[0, -0.08, 0]}>
        <cylinderGeometry args={[2.35, 2.48, 0.16, 28]} />
        <meshStandardMaterial color="#e6c39a" roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.02, 0.12]}>
        <cylinderGeometry args={[1.55, 1.55, 0.05, 24]} />
        <meshStandardMaterial color="#f4c7b4" roughness={0.92} />
      </mesh>
      <Window />
      <Plant />
      <Cat reduced={reduced} />
      <Flowers count={doneCount} />
      {showTable && <DinnerTable filled={Boolean(mealTitle)} />}
      {showMailbox && <Mailbox />}
      {reminderCount > 0 && <Flags count={Math.min(reminderCount, 3)} />}
      {people.slice(0, 8).map((person, index) => (
        <Character
          key={person.id}
          person={person}
          index={index}
          count={Math.min(people.length, 8)}
          cheer={cheer}
          busy={instances.some((item) => item.status === 'in_progress' && (item.assigneeId === person.id || item.assigneeId === null))}
          reduced={reduced}
        />
      ))}
      {visible.map((instance, index) => {
        const chore = chores.find((item) => item.id === instance.choreId)
        if (!chore) return null
        return (
          <Charm
            key={instance.id}
            name={chore.name}
            status={instance.status}
            index={index}
            count={visible.length}
            reduced={reduced}
            onCycle={() => onCycle(instance.id)}
          />
        )
      })}
    </>
  )
}

function Window() {
  return (
    <group position={[0, 1.42, -1.15]}>
      <mesh>
        <circleGeometry args={[0.62, 24]} />
        <meshStandardMaterial color="#b9e4f6" />
      </mesh>
      <mesh>
        <torusGeometry args={[0.62, 0.055, 8, 22]} />
        <meshStandardMaterial color="#d0895c" roughness={0.7} />
      </mesh>
      <mesh position={[0.22, 0.16, 0.04]}>
        <sphereGeometry args={[0.12, 12, 12]} />
        <meshStandardMaterial color="#ffd56a" emissive="#ffd56a" emissiveIntensity={0.35} />
      </mesh>
    </group>
  )
}

function Plant() {
  return (
    <group position={[-1.65, 0.12, -0.35]}>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[0.12, 0.1, 0.16, 10]} />
        <meshStandardMaterial color="#e07a4c" />
      </mesh>
      <mesh position={[0, 0.28, 0]}>
        <sphereGeometry args={[0.16, 12, 12]} />
        <meshStandardMaterial color="#7dae6e" />
      </mesh>
      <mesh position={[0.12, 0.34, 0.04]}>
        <sphereGeometry args={[0.1, 10, 10]} />
        <meshStandardMaterial color="#5e9464" />
      </mesh>
    </group>
  )
}

function Cat({ reduced }: { reduced: boolean }) {
  const tail = useRef<Mesh>(null)
  useFrame(({ clock }) => {
    if (reduced || !tail.current) return
    tail.current.rotation.z = Math.sin(clock.elapsedTime * 1.4) * 0.4
  })
  return (
    <group position={[1.55, 0.14, 0.45]}>
      <mesh scale={[0.34, 0.22, 0.22]}>
        <sphereGeometry args={[1, 14, 12]} />
        <meshStandardMaterial color="#f6e7d4" />
      </mesh>
      <mesh position={[-0.16, 0.16, 0.08]}>
        <sphereGeometry args={[0.08, 10, 10]} />
        <meshStandardMaterial color="#e7c3a4" />
      </mesh>
      <mesh position={[-0.02, 0.16, 0.1]}>
        <sphereGeometry args={[0.08, 10, 10]} />
        <meshStandardMaterial color="#e7c3a4" />
      </mesh>
      <mesh ref={tail} position={[0.28, 0.08, 0]} rotation={[0, 0, 0.6]}>
        <cylinderGeometry args={[0.025, 0.04, 0.22, 8]} />
        <meshStandardMaterial color="#e7c3a4" />
      </mesh>
    </group>
  )
}

function Flowers({ count }: { count: number }) {
  const total = Math.min(count, 8)
  return (
    <group>
      {Array.from({ length: total }, (_, index) => {
        const x = -1.15 + (index * 2.3) / Math.max(total, 1)
        return (
          <group key={index} position={[x, 0.08, -0.78]}>
            <mesh position={[0, 0.1, 0]}>
              <cylinderGeometry args={[0.012, 0.012, 0.16, 6]} />
              <meshStandardMaterial color="#6eae78" />
            </mesh>
            <mesh position={[0, 0.2, 0]}>
              <sphereGeometry args={[0.05, 8, 8]} />
              <meshStandardMaterial color={index % 2 ? '#f4a3c2' : '#ffd56a'} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

function DinnerTable({ filled }: { filled: boolean }) {
  return (
    <group position={[-1.15, 0.2, 0.62]}>
      <mesh position={[0, -0.16, 0]}>
        <cylinderGeometry args={[0.06, 0.08, 0.28, 10]} />
        <meshStandardMaterial color="#c9845a" />
      </mesh>
      <mesh>
        <cylinderGeometry args={[0.28, 0.28, 0.07, 16]} />
        <meshStandardMaterial color="#efd0aa" />
      </mesh>
      {filled && (
        <mesh position={[0, 0.1, 0]}>
          <sphereGeometry args={[0.1, 12, 12]} />
          <meshStandardMaterial color="#f2c14e" />
        </mesh>
      )}
    </group>
  )
}

function Mailbox() {
  return (
    <group position={[1.35, 0.28, 0.85]}>
      <mesh position={[0, 0.16, 0]}>
        <boxGeometry args={[0.28, 0.2, 0.16]} />
        <meshStandardMaterial color="#6a8fce" />
      </mesh>
      <mesh position={[0.16, 0.28, 0]} rotation={[0, 0, -0.6]}>
        <boxGeometry args={[0.05, 0.16, 0.03]} />
        <meshStandardMaterial color="#e07a4c" />
      </mesh>
    </group>
  )
}

function Flags({ count }: { count: number }) {
  return (
    <group>
      {Array.from({ length: count }, (_, index) => (
        <group key={index} position={[-0.4 + index * 0.28, 0.16, -0.45]}>
          <mesh position={[0, 0.18, 0]}>
            <cylinderGeometry args={[0.012, 0.012, 0.36, 6]} />
            <meshStandardMaterial color="#c9845a" />
          </mesh>
          <mesh position={[0.06, 0.3, 0]}>
            <boxGeometry args={[0.12, 0.08, 0.02]} />
            <meshStandardMaterial color={index % 2 ? '#f4a3c2' : '#ffd56a'} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// Real heights in inches: Gage 5'11", Alexa 5'4", Lilah 4'0".
const FULL_BODY: Partial<Record<AvatarId, { src: string; inches: number; aspect: number }>> = {
  gage: { src: '/avatars/gage-full.png', inches: 71, aspect: 320 / 980 },
  alexa: { src: '/avatars/alexa-full.png', inches: 64, aspect: 258 / 910 },
  lilah: { src: '/avatars/lilah-full.png', inches: 48, aspect: 263 / 680 },
}
const GAGE_HEIGHT = 1.52
const portraitCache = new Map<string, Texture>()
let shadowTexture: Texture | null = null

function contactShadowMap() {
  if (shadowTexture) return shadowTexture
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  const fade = ctx.createRadialGradient(64, 64, 6, 64, 64, 64)
  fade.addColorStop(0, 'rgba(112, 68, 46, 0.5)')
  fade.addColorStop(0.42, 'rgba(112, 68, 46, 0.18)')
  fade.addColorStop(1, 'rgba(112, 68, 46, 0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, 128, 128)
  shadowTexture = new CanvasTexture(canvas)
  shadowTexture.colorSpace = SRGBColorSpace
  return shadowTexture
}

function ContactShadow({ width }: { width: number }) {
  const map = useMemo(() => contactShadowMap(), [])
  if (!map) return null
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0.02]}>
      <planeGeometry args={[width, width * 0.42]} />
      <meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function FullBody({ src, height, aspect }: { src: string; height: number; aspect: number }) {
  const invalidate = useThree((state) => state.invalidate)
  const map = useMemo(() => {
    const cached = portraitCache.get(src)
    if (cached) return cached
    const texture = new TextureLoader().load(src, () => invalidate())
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    portraitCache.set(src, texture)
    return texture
  }, [src, invalidate])
  return (
    <Billboard position={[0, height / 2 + 0.046, 0]} lockX>
      <mesh>
        <planeGeometry args={[height * aspect, height]} />
        <meshBasicMaterial map={map} transparent alphaTest={0.04} toneMapped={false} />
      </mesh>
    </Billboard>
  )
}

function Character({ person, index, count, cheer, busy, reduced }: { person: Person; index: number; count: number; cheer: number; busy: boolean; reduced: boolean }) {
  const group = useRef<Group>(null)
  const eyes = useRef<Group>(null)
  const prev = useRef(cheer)
  const hopUntil = useRef(0)
  const kid = person.avatar === 'lilah'
  const look = miiLook(person.avatar)
  const gap = count <= 3 ? 0.98 : 0.74
  const x = -((count - 1) * gap) / 2 + index * gap
  useFrame(({ clock }) => {
    if (!group.current) return
    if (reduced) {
      if (eyes.current) eyes.current.scale.y = 1
      return
    }
    if (cheer !== prev.current) {
      prev.current = cheer
      hopUntil.current = clock.elapsedTime + 0.85
    }
    const speed = busy ? 2.6 : 1.4
    const idle = Math.sin(clock.elapsedTime * speed + index) * 0.045
    const hopping = clock.elapsedTime < hopUntil.current
    const hop = hopping ? Math.abs(Math.sin((hopUntil.current - clock.elapsedTime) * 10)) * 0.18 : 0
    group.current.position.y = idle + hop
    if (eyes.current) {
      const cycle = (clock.elapsedTime + index * 0.73) % 4.2
      const closing = cycle > 3.82
      eyes.current.scale.y = closing && cycle < 3.98 ? 0.12 : closing ? 0.5 : 1
    }
  })
  const eyeY = kid ? 0.012 : 0.01
  const eyeX = kid ? 0.052 : 0.05
  const body = FULL_BODY[person.avatar]
  const bodyHeight = body ? GAGE_HEIGHT * (body.inches / 71) : 0
  return (
    <group position={[x, 0, 0.22]}>
      {body ? <ContactShadow width={bodyHeight * body.aspect * 0.92} /> : null}
      <group ref={group}>
      {body ? (
        <FullBody src={body.src} height={bodyHeight} aspect={body.aspect} />
      ) : (
      <>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[kid ? 0.17 : 0.23, 16]} />
        <meshBasicMaterial color="#e7c4a4" transparent opacity={0.45} />
      </mesh>
      <group scale={kid ? 0.78 : 1}>
        <MiiBody avatar={person.avatar} shirt={person.color} skin={look.skin} />
        <group position={[0, 1.05, 0]}>
          {/* Pixar-proportioned head with soft warm sheen */}
          <mesh scale={kid ? [1.05, 1.12, 0.96] : [1.02, 1.16, 0.94]}>
            <sphereGeometry args={[0.148, 22, 18]} />
            <meshStandardMaterial color={look.skin} roughness={0.68} metalness={0.02} />
          </mesh>
          {/* Soft Pixar-style lower cheek fullness */}
          <mesh position={[0, -0.032, 0.024]} scale={kid ? [1.02, 0.78, 0.88] : [0.96, 0.76, 0.85]}>
            <sphereGeometry args={[0.132, 16, 12]} />
            <meshStandardMaterial color={look.skin} roughness={0.68} metalness={0.02} />
          </mesh>
          {/* Cute sculpted ears */}
          <MiiEars skin={look.skin} hasStud={person.avatar === 'gage'} />
          {/* Rosy Pixar blush on cheeks */}
          <CheekBlush blush={look.blush} />
          <MiiHair avatar={person.avatar} shirt={person.color} hair={look.hair} hair2={look.hair2} />
          <Brow x={-0.048} y={kid ? 0.068 : 0.064} color={look.brow} tilt={person.avatar === 'gage' ? 0.14 : 0.2} thick={person.avatar === 'gage'} />
          <Brow x={0.048} y={kid ? 0.068 : 0.064} color={look.brow} tilt={person.avatar === 'gage' ? -0.14 : -0.2} thick={person.avatar === 'gage'} />
          <group ref={eyes} position={[0, eyeY, 0]}>
            <MiiEye x={-eyeX} z={faceDepth(eyeX, eyeY) + 0.008} iris={look.iris} skin={look.skin} big={kid} lashes={person.avatar === 'alexa' || kid} />
            <MiiEye x={eyeX} z={faceDepth(eyeX, eyeY) + 0.008} iris={look.iris} skin={look.skin} big={kid} lashes={person.avatar === 'alexa' || kid} />
          </group>
          {/* Cute button nose */}
          <mesh position={[0, -0.018, faceDepth(0, -0.018) + 0.012]} scale={person.avatar === 'gage' ? [1.05, 1.15, 1.1] : [1.1, 0.92, 1]}>
            <sphereGeometry args={[0.016, 10, 8]} />
            <meshStandardMaterial color={look.nose} roughness={0.65} />
          </mesh>
          {person.avatar === 'alexa' && <NoseStud />}
          {(person.avatar === 'alexa' || person.avatar === 'lilah') && <Freckles />}
          {person.avatar === 'gage' && <Beard />}
          <PixarSmile avatar={person.avatar} kid={kid} />
        </group>
      </group>
      </>
      )}
      </group>
    </group>
  )
}

function MiiBody({ avatar, shirt, skin }: { avatar: AvatarId; shirt: string; skin: string }) {
  const isLilah = avatar === 'lilah'
  const isAlexa = avatar === 'alexa'
  const pantsColor = isLilah ? '#5b7db1' : isAlexa ? '#323842' : '#58514b'
  const shoeColor = isLilah ? '#f278b8' : isAlexa ? '#f4efe9' : '#3d3733'
  return (
    <group>
      {/* Left and Right Legs */}
      <mesh position={[-0.08, 0.19, 0]}>
        <cylinderGeometry args={[0.046, 0.05, 0.28, 10]} />
        <meshStandardMaterial color={pantsColor} roughness={0.88} />
      </mesh>
      <mesh position={[0.08, 0.19, 0]}>
        <cylinderGeometry args={[0.046, 0.05, 0.28, 10]} />
        <meshStandardMaterial color={pantsColor} roughness={0.88} />
      </mesh>
      {/* Lilah's signature cute pink rainboots! */}
      {isLilah ? (
        <>
          <group position={[-0.08, 0.09, 0]}>
            <mesh position={[0, 0.03, 0]}>
              <cylinderGeometry args={[0.056, 0.054, 0.13, 10]} />
              <meshStandardMaterial color="#f278b8" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.095, 0]}>
              <torusGeometry args={[0.054, 0.008, 6, 12]} />
              <meshStandardMaterial color="#ff9ed2" roughness={0.5} />
            </mesh>
            <mesh position={[0, -0.035, 0.024]} scale={[1.05, 0.62, 1.45]}>
              <sphereGeometry args={[0.058, 10, 8]} />
              <meshStandardMaterial color="#e05c9f" roughness={0.45} />
            </mesh>
          </group>
          <group position={[0.08, 0.09, 0]}>
            <mesh position={[0, 0.03, 0]}>
              <cylinderGeometry args={[0.056, 0.054, 0.13, 10]} />
              <meshStandardMaterial color="#f278b8" roughness={0.45} />
            </mesh>
            <mesh position={[0, 0.095, 0]}>
              <torusGeometry args={[0.054, 0.008, 6, 12]} />
              <meshStandardMaterial color="#ff9ed2" roughness={0.5} />
            </mesh>
            <mesh position={[0, -0.035, 0.024]} scale={[1.05, 0.62, 1.45]}>
              <sphereGeometry args={[0.058, 10, 8]} />
              <meshStandardMaterial color="#e05c9f" roughness={0.45} />
            </mesh>
          </group>
        </>
      ) : (
        <>
          <mesh position={[-0.08, 0.05, 0.024]} scale={[1, 0.54, 1.42]}>
            <sphereGeometry args={[0.056, 10, 8]} />
            <meshStandardMaterial color={shoeColor} roughness={0.85} />
          </mesh>
          <mesh position={[0.08, 0.05, 0.024]} scale={[1, 0.54, 1.42]}>
            <sphereGeometry args={[0.056, 10, 8]} />
            <meshStandardMaterial color={shoeColor} roughness={0.85} />
          </mesh>
        </>
      )}
      {/* Rounded Pixar torso */}
      <mesh position={[0, 0.56, 0]} scale={[1.42, 1.25, 0.96]}>
        <sphereGeometry args={[0.22, 18, 14]} />
        <meshStandardMaterial color={shirt} roughness={0.82} metalness={0} />
      </mesh>
      {/* Cute crew-neck collar detail */}
      <mesh position={[0, 0.81, 0.02]} rotation={[1.35, 0, 0]}>
        <torusGeometry args={[0.068, 0.014, 6, 14]} />
        <meshStandardMaterial color={shirt} roughness={0.85} />
      </mesh>
      {/* Neck */}
      <mesh position={[0, 0.86, 0]}>
        <cylinderGeometry args={[0.046, 0.055, 0.11, 10]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      <Arm side={-1} skin={skin} shirt={shirt} />
      <Arm side={1} skin={skin} shirt={shirt} />
    </group>
  )
}

function Arm({ side, skin, shirt }: { side: -1 | 1; skin: string; shirt: string }) {
  return (
    <group position={[side * 0.31, 0.67, 0]} rotation={[0.15, 0, side * -0.14]}>
      {/* Short t-shirt sleeve cap */}
      <mesh position={[0, -0.03, 0]} scale={[1.05, 0.85, 1.05]}>
        <sphereGeometry args={[0.052, 10, 8]} />
        <meshStandardMaterial color={shirt} roughness={0.82} />
      </mesh>
      <mesh position={[0, -0.13, 0]}>
        <cylinderGeometry args={[0.033, 0.038, 0.23, 8]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      <mesh position={[0, -0.26, 0.02]}>
        <sphereGeometry args={[0.043, 10, 8]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
    </group>
  )
}

function MiiEars({ skin, hasStud }: { skin: string; hasStud: boolean }) {
  return (
    <group>
      <mesh position={[-0.148, -0.008, 0.01]} scale={[0.45, 0.78, 0.55]}>
        <sphereGeometry args={[0.048, 10, 8]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      <mesh position={[0.148, -0.008, 0.01]} scale={[0.45, 0.78, 0.55]}>
        <sphereGeometry args={[0.048, 10, 8]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      {hasStud && (
        <>
          <mesh position={[-0.165, -0.026, 0.025]}>
            <octahedronGeometry args={[0.012, 1]} />
            <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.85} emissive="#ffffff" emissiveIntensity={0.22} />
          </mesh>
          <mesh position={[0.165, -0.026, 0.025]}>
            <octahedronGeometry args={[0.011, 1]} />
            <meshStandardMaterial color="#ffffff" roughness={0.12} metalness={0.85} emissive="#ffffff" emissiveIntensity={0.18} />
          </mesh>
        </>
      )}
    </group>
  )
}

function CheekBlush({ blush }: { blush: string }) {
  return (
    <group>
      <mesh position={[-0.078, -0.024, faceDepth(0.078, -0.024) + 0.003]} scale={[1.2, 0.75, 0.3]}>
        <sphereGeometry args={[0.026, 8, 6]} />
        <meshBasicMaterial color={blush} transparent opacity={0.32} />
      </mesh>
      <mesh position={[0.078, -0.024, faceDepth(0.078, -0.024) + 0.003]} scale={[1.2, 0.75, 0.3]}>
        <sphereGeometry args={[0.026, 8, 6]} />
        <meshBasicMaterial color={blush} transparent opacity={0.32} />
      </mesh>
    </group>
  )
}

function MiiEye({ x, z, iris, skin, big, lashes }: { x: number; z: number; iris: string; skin: string; big: boolean; lashes: boolean }) {
  const r = big ? 0.033 : 0.027
  const side = x < 0 ? -1 : 1
  return (
    <group position={[x, 0, z]}>
      {/* Sclera */}
      <mesh scale={[0.92, 1.16, 0.42]}>
        <sphereGeometry args={[r, 12, 10]} />
        <meshBasicMaterial color="#fffdfb" />
      </mesh>
      {/* Upper warm eyelid crease */}
      <mesh position={[0, r * 0.85, r * 0.12]} rotation={[0.18, 0, side * -0.08]} scale={[1.04, 0.32, 0.5]}>
        <sphereGeometry args={[r, 10, 6]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      {/* Subtle dark eyelash line for Alexa & Lilah */}
      {lashes && (
        <mesh position={[side * r * 0.15, r * 0.78, r * 0.2]} rotation={[0.2, 0, side * -0.22]} scale={[1.05, 0.18, 0.38]}>
          <sphereGeometry args={[r, 8, 6]} />
          <meshBasicMaterial color="#362018" />
        </mesh>
      )}
      {/* Rich Pixar Iris */}
      <mesh position={[0, -r * 0.03, r * 0.24]} scale={[0.82, 1.02, 0.4]}>
        <sphereGeometry args={[r * 0.66, 10, 8]} />
        <meshBasicMaterial color={iris} />
      </mesh>
      {/* Deep Pupil */}
      <mesh position={[0, -r * 0.03, r * 0.41]} scale={[0.85, 1, 0.35]}>
        <sphereGeometry args={[r * 0.34, 8, 6]} />
        <meshBasicMaterial color="#1e120c" />
      </mesh>
      {/* Primary glossy catchlight */}
      <mesh position={[r * 0.22, r * 0.24, r * 0.49]}>
        <sphereGeometry args={[r * 0.15, 6, 6]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
      {/* Secondary tiny catchlight */}
      <mesh position={[-r * 0.18, -r * 0.2, r * 0.48]}>
        <sphereGeometry args={[r * 0.075, 5, 5]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  )
}

function Brow({ x, y, color, tilt, thick }: { x: number; y: number; color: string; tilt: number; thick?: boolean }) {
  return (
    <mesh position={[x, y, faceDepth(Math.abs(x), y) + 0.011]} rotation={[0.25, 0, tilt]} scale={[1, thick ? 1.35 : 1, 1]}>
      <capsuleGeometry args={[0.0055, 0.038, 4, 8]} />
      <meshStandardMaterial color={color} roughness={0.85} />
    </mesh>
  )
}

function PixarSmile({ avatar, kid }: { avatar: AvatarId; kid: boolean }) {
  const isAlexa = avatar === 'alexa'
  const y = kid ? -0.058 : isAlexa ? -0.052 : -0.048
  const z = faceDepth(0, y) + 0.012
  if (isAlexa || kid) {
    return (
      <group position={[0, y, z]}>
        {/* Joyful open smile arc */}
        <mesh rotation={[0.22, 0, Math.PI]} scale={kid ? [1.1, 0.85, 1] : [1.18, 0.9, 1]}>
          <torusGeometry args={[0.038, 0.0065, 6, 12, Math.PI]} />
          <meshBasicMaterial color={kid ? '#d45d68' : '#c95b62'} />
        </mesh>
        {/* Bright Pixar toothy grin */}
        <mesh position={[0, -0.009, 0.001]} scale={kid ? [0.95, 0.35, 0.35] : [1.08, 0.38, 0.35]}>
          <sphereGeometry args={[0.028, 10, 6]} />
          <meshBasicMaterial color="#fffaf5" />
        </mesh>
      </group>
    )
  }
  return (
    <mesh position={[0, y, z]} rotation={[0.25, 0, Math.PI]} scale={[0.82, 0.6, 1]}>
      <torusGeometry args={[0.04, 0.0055, 6, 10, Math.PI]} />
      <meshBasicMaterial color="#a85a52" />
    </mesh>
  )
}

function faceDepth(x: number, y: number): number {
  const rx = 0.148
  const ry = 0.171
  const rz = 0.138
  const inside = 1 - (x * x) / (rx * rx) - (y * y) / (ry * ry)
  return Math.sqrt(Math.max(inside, 0.05)) * rz
}

function Beard() {
  return (
    <group>
      {/* Full sculpted chestnut lower beard */}
      <mesh position={[0, -0.095, 0.072]} scale={[1.12, 0.78, 0.82]}>
        <sphereGeometry args={[0.108, 16, 12]} />
        <meshStandardMaterial color="#7b3f2a" roughness={0.88} />
      </mesh>
      {/* Chin beard taper */}
      <mesh position={[0, -0.145, 0.088]} scale={[0.78, 0.58, 0.68]}>
        <sphereGeometry args={[0.085, 12, 10]} />
        <meshStandardMaterial color="#8d4e38" roughness={0.88} />
      </mesh>
      {/* Cheek/jawline beard connection */}
      <mesh position={[-0.095, -0.048, 0.055]} rotation={[0, 0, 0.35]} scale={[0.45, 0.88, 0.65]}>
        <sphereGeometry args={[0.075, 10, 8]} />
        <meshStandardMaterial color="#7b3f2a" roughness={0.9} />
      </mesh>
      <mesh position={[0.095, -0.048, 0.055]} rotation={[0, 0, -0.35]} scale={[0.45, 0.88, 0.65]}>
        <sphereGeometry args={[0.075, 10, 8]} />
        <meshStandardMaterial color="#7b3f2a" roughness={0.9} />
      </mesh>
      {/* Warm handlebar/full mustache */}
      <mesh position={[-0.026, -0.036, 0.136]} rotation={[0, 0, 0.22]} scale={[1.05, 0.42, 0.55]}>
        <sphereGeometry args={[0.034, 10, 8]} />
        <meshStandardMaterial color="#8d4e38" roughness={0.86} />
      </mesh>
      <mesh position={[0.026, -0.036, 0.136]} rotation={[0, 0, -0.22]} scale={[1.05, 0.42, 0.55]}>
        <sphereGeometry args={[0.034, 10, 8]} />
        <meshStandardMaterial color="#8d4e38" roughness={0.86} />
      </mesh>
      {/* Soul patch */}
      <mesh position={[0, -0.072, 0.132]} scale={[0.55, 0.65, 0.45]}>
        <sphereGeometry args={[0.024, 8, 6]} />
        <meshStandardMaterial color="#7b3f2a" roughness={0.88} />
      </mesh>
    </group>
  )
}

function NoseStud() {
  return (
    <mesh position={[0.017, -0.022, faceDepth(0.017, -0.022) + 0.012]} rotation={[0.2, 0.4, -0.3]}>
      <torusGeometry args={[0.0065, 0.0018, 6, 10]} />
      <meshStandardMaterial color="#e6dfd5" roughness={0.22} metalness={0.8} />
    </mesh>
  )
}

function Freckles() {
  const dots: [number, number][] = [
    [-0.058, -0.006],
    [-0.044, -0.018],
    [-0.068, -0.02],
    [-0.022, -0.008],
    [0.022, -0.008],
    [0.058, -0.006],
    [0.044, -0.018],
    [0.068, -0.02],
  ]
  return (
    <group>
      {dots.map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x, y, faceDepth(Math.abs(x), y) + 0.006]}>
          <sphereGeometry args={[0.0042, 5, 4]} />
          <meshBasicMaterial color="#cf8e6d" />
        </mesh>
      ))}
    </group>
  )
}

function MiiHair({ avatar, shirt, hair, hair2 }: { avatar: AvatarId; shirt: string; hair: string; hair2: string }) {
  return (
    <group>
      <mesh position={[0, 0.075, -0.065]} scale={[1.08, 0.82, 0.82]}>
        <sphereGeometry args={[0.185, 16, 12]} />
        <meshStandardMaterial color={hair} roughness={0.78} />
      </mesh>
      <mesh position={[0, 0.01, -0.095]} scale={[1.08, 1.05, 0.65]}>
        <sphereGeometry args={[0.162, 14, 10]} />
        <meshStandardMaterial color={hair} roughness={0.78} />
      </mesh>
      {avatar === 'gage' && <GageHair hair={hair} hair2={hair2} />}
      {avatar === 'alexa' && <AlexaHair hair={hair} hair2={hair2} />}
      {avatar === 'lilah' && <LilahHair hair={hair} hair2={hair2} shirt={shirt} />}
      {avatar !== 'gage' && avatar !== 'alexa' && avatar !== 'lilah' && (
        <mesh position={[0, 0.07, 0.09]} scale={[1.15, 0.28, 0.4]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color={hair} roughness={0.85} />
        </mesh>
      )}
      {avatar === 'bear' && <BearEars />}
      {avatar === 'cat' && <CatEars />}
      {avatar === 'star' && <mesh position={[0, 0.2, 0]}><octahedronGeometry args={[0.05, 0]} /><meshStandardMaterial color="#ffd56a" roughness={0.6} /></mesh>}
      {avatar === 'flower' && <mesh position={[0, 0.19, 0.03]}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#f4a3c2" roughness={0.7} /></mesh>}
      {avatar === 'sun' && <mesh position={[0, 0.02, -0.02]}><torusGeometry args={[0.22, 0.016, 6, 14]} /><meshStandardMaterial color="#ffd56a" roughness={0.6} /></mesh>}
      {avatar === 'sprout' && <mesh position={[0, 0.2, 0]}><sphereGeometry args={[0.035, 8, 6]} /><meshStandardMaterial color="#7dae6e" roughness={0.7} /></mesh>}
    </group>
  )
}

function GageHair({ hair, hair2 }: { hair: string; hair2: string }) {
  return (
    <group>
      {/* Textured wavy crown quiff */}
      <mesh position={[0, 0.152, 0.015]} scale={[0.98, 0.52, 0.88]}>
        <sphereGeometry args={[0.125, 14, 10]} />
        <meshStandardMaterial color={hair} roughness={0.75} />
      </mesh>
      <mesh position={[-0.035, 0.165, 0.048]} rotation={[0.15, 0, 0.22]} scale={[0.72, 0.36, 0.62]}>
        <sphereGeometry args={[0.088, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={0.72} />
      </mesh>
      <mesh position={[0.045, 0.158, 0.052]} rotation={[0.12, 0, -0.28]} scale={[0.68, 0.34, 0.58]}>
        <sphereGeometry args={[0.082, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={0.72} />
      </mesh>
      {/* Front hairline wave */}
      <mesh position={[0, 0.115, 0.092]} scale={[1.18, 0.28, 0.42]}>
        <sphereGeometry args={[0.09, 12, 8]} />
        <meshStandardMaterial color={hair} roughness={0.76} />
      </mesh>
      {/* Clean tapered temple fades */}
      <mesh position={[-0.142, 0.048, 0.005]} scale={[0.28, 0.48, 0.56]}>
        <sphereGeometry args={[0.082, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={0.85} />
      </mesh>
      <mesh position={[0.142, 0.048, 0.005]} scale={[0.28, 0.48, 0.56]}>
        <sphereGeometry args={[0.082, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={0.85} />
      </mesh>
    </group>
  )
}

function AlexaHair({ hair, hair2 }: { hair: string; hair2: string }) {
  const curls: [number, number, number, number][] = [
    [-0.15, 0.12, 0.04, 0.072],
    [-0.19, 0.02, 0.065, 0.078],
    [-0.22, -0.1, 0.085, 0.082],
    [-0.21, -0.24, 0.095, 0.078],
    [-0.18, -0.38, 0.09, 0.074],
    [-0.15, -0.52, 0.08, 0.068],
    [-0.12, -0.65, 0.065, 0.058],
    [-0.14, -0.18, -0.04, 0.082],
    [-0.13, -0.34, -0.04, 0.076],
  ]
  return (
    <group>
      {/* Voluminous curly crown */}
      <mesh position={[-0.04, 0.165, 0.01]} scale={[1.05, 0.68, 0.9]}>
        <sphereGeometry args={[0.11, 12, 10]} />
        <meshStandardMaterial color={hair} roughness={0.72} />
      </mesh>
      <mesh position={[0.045, 0.172, 0.015]} scale={[1.08, 0.72, 0.92]}>
        <sphereGeometry args={[0.115, 12, 10]} />
        <meshStandardMaterial color={hair2} roughness={0.72} />
      </mesh>
      {/* Swept front curls framing forehead */}
      <mesh position={[-0.075, 0.115, 0.092]} rotation={[0, 0, 0.35]} scale={[1.1, 0.48, 0.55]}>
        <sphereGeometry args={[0.072, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={0.74} />
      </mesh>
      <mesh position={[0.075, 0.115, 0.092]} rotation={[0, 0, -0.35]} scale={[1.1, 0.48, 0.55]}>
        <sphereGeometry args={[0.072, 10, 8]} />
        <meshStandardMaterial color={hair2} roughness={0.74} />
      </mesh>
      {curls.map(([x, y, z, r], i) => (
        <mesh key={`l${i}`} position={[x, y, z]}>
          <sphereGeometry args={[r, 10, 8]} />
          <meshStandardMaterial color={i % 2 === 0 ? hair : hair2} roughness={0.74} />
        </mesh>
      ))}
      {curls.map(([x, y, z, r], i) => (
        <mesh key={`r${i}`} position={[-x, y, z]}>
          <sphereGeometry args={[r, 10, 8]} />
          <meshStandardMaterial color={i % 2 === 1 ? hair : hair2} roughness={0.74} />
        </mesh>
      ))}
    </group>
  )
}

function LilahHair({ hair, hair2, shirt }: { hair: string; hair2: string; shirt: string }) {
  return (
    <group>
      {/* Soft side-swept strawberry-blonde bangs */}
      <mesh position={[0.032, 0.11, 0.088]} scale={[1.18, 0.42, 0.5]} rotation={[0, 0, -0.22]}>
        <sphereGeometry args={[0.105, 12, 10]} />
        <meshStandardMaterial color={hair} roughness={0.7} />
      </mesh>
      <mesh position={[-0.075, 0.105, 0.082]} scale={[0.85, 0.38, 0.45]} rotation={[0, 0, 0.32]}>
        <sphereGeometry args={[0.085, 10, 8]} />
        <meshStandardMaterial color={hair2} roughness={0.7} />
      </mesh>
      {/* Wavy shoulder-length locks on left and right */}
      <mesh position={[-0.145, -0.08, 0.04]} scale={[0.52, 1.55, 0.58]} rotation={[0.08, 0, 0.1]}>
        <sphereGeometry args={[0.11, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={0.72} />
      </mesh>
      <mesh position={[-0.135, -0.25, 0.065]} scale={[0.46, 1.35, 0.5]} rotation={[-0.08, 0, -0.08]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshStandardMaterial color={hair2} roughness={0.72} />
      </mesh>
      <mesh position={[0.145, -0.08, 0.04]} scale={[0.52, 1.55, 0.58]} rotation={[0.08, 0, -0.1]}>
        <sphereGeometry args={[0.11, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={0.72} />
      </mesh>
      <mesh position={[0.135, -0.25, 0.065]} scale={[0.46, 1.35, 0.5]} rotation={[-0.08, 0, 0.08]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshStandardMaterial color={hair2} roughness={0.72} />
      </mesh>
      {/* Cute berry/purple bow hair clip on top-left */}
      <group position={[-0.095, 0.135, 0.085]} rotation={[0.15, 0.25, 0.42]}>
        <mesh position={[-0.018, 0, 0]} scale={[1.15, 0.72, 0.45]}>
          <sphereGeometry args={[0.02, 8, 6]} />
          <meshStandardMaterial color={shirt || '#9b4dca'} roughness={0.55} />
        </mesh>
        <mesh position={[0.018, 0, 0]} scale={[1.15, 0.72, 0.45]}>
          <sphereGeometry args={[0.02, 8, 6]} />
          <meshStandardMaterial color={shirt || '#9b4dca'} roughness={0.55} />
        </mesh>
        <mesh position={[0, 0, 0.004]}>
          <sphereGeometry args={[0.009, 6, 6]} />
          <meshStandardMaterial color="#fff8ef" roughness={0.5} />
        </mesh>
      </group>
    </group>
  )
}

function BearEars() {
  return (
    <group>
      <mesh position={[-0.1, 0.15, 0]}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#6b4a32" roughness={1} /></mesh>
      <mesh position={[0.1, 0.15, 0]}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#6b4a32" roughness={1} /></mesh>
    </group>
  )
}

function CatEars() {
  return (
    <group>
      <mesh position={[-0.08, 0.17, 0]} rotation={[0, 0, 0.4]}><coneGeometry args={[0.035, 0.07, 6]} /><meshStandardMaterial color="#c9845a" roughness={1} /></mesh>
      <mesh position={[0.08, 0.17, 0]} rotation={[0, 0, -0.4]}><coneGeometry args={[0.035, 0.07, 6]} /><meshStandardMaterial color="#c9845a" roughness={1} /></mesh>
    </group>
  )
}

function miiLook(avatar: AvatarId): { skin: string; iris: string; hair: string; hair2: string; brow: string; nose: string; blush: string } {
  if (avatar === 'gage') return { skin: '#dfb995', iris: '#6b532e', hair: '#2e2018', hair2: '#4d392e', brow: '#2e2018', nose: '#c99b76', blush: '#d9826c' }
  if (avatar === 'alexa') return { skin: '#f6d2be', iris: '#4e2e1e', hair: '#8c4328', hair2: '#b5633c', brow: '#5e3022', nose: '#e5ab94', blush: '#f28b82' }
  if (avatar === 'lilah') return { skin: '#f9d8c6', iris: '#7a4b26', hair: '#de9b5c', hair2: '#c57c42', brow: '#b8733c', nose: '#eca995', blush: '#f68e9c' }
  if (avatar === 'sprout') return { skin: '#f0c8b0', iris: '#5c4034', hair: '#3f6e52', hair2: '#3f6e52', brow: '#3f6e52', nose: '#d7b09a', blush: '#eb8f82' }
  if (avatar === 'sun' || avatar === 'star') return { skin: '#f0c8b0', iris: '#5c4034', hair: '#c9845a', hair2: '#c9845a', brow: '#8a5a3c', nose: '#d7b09a', blush: '#eb8f82' }
  return { skin: '#f0c8b0', iris: '#5c4034', hair: '#6b4a32', hair2: '#6b4a32', brow: '#5c4034', nose: '#d7b09a', blush: '#eb8f82' }
}

function Charm({ name, status, index, count, reduced, onCycle }: { name: string; status: Status; index: number; count: number; reduced: boolean; onCycle: () => void }) {
  const [burst, setBurst] = useState(false)
  const prev = useRef(status)
  useEffect(() => {
    if (prev.current !== 'done' && status === 'done' && !reduced) {
      setBurst(true)
      const timer = window.setTimeout(() => setBurst(false), 1100)
      prev.current = status
      return () => window.clearTimeout(timer)
    }
    prev.current = status
  }, [status, reduced])
  const position = arcPosition(index, count)
  const kind = charmKind(name)
  const body = (
    <group onClick={(event) => { event.stopPropagation(); onCycle() }}>
      <CharmShape kind={kind} status={status} />
      {burst && <Burst color="#ffd56a" />}
    </group>
  )
  return (
    <group position={position}>
      {reduced || status === 'done' ? body : <Float speed={1.5} rotationIntensity={0.15} floatIntensity={0.35}>{body}</Float>}
    </group>
  )
}

function CharmShape({ kind, status }: { kind: string; status: Status }) {
  const color = status === 'done' ? '#f2c14e' : '#fff8ef'
  const emissive = status === 'in_progress' ? '#ffb703' : '#000000'
  const intensity = status === 'in_progress' ? 0.35 : 0
  const scale = status === 'done' ? 0.72 : 1
  return (
    <group scale={scale}>
      {kind === 'laundry' && (
        <mesh>
          <boxGeometry args={[0.34, 0.36, 0.28]} />
          <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
      {kind === 'litter' && (
        <mesh position={[0, -0.04, 0]}>
          <boxGeometry args={[0.38, 0.14, 0.26]} />
          <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
      {kind === 'bath' && (
        <mesh scale={[0.8, 1.15, 0.8]}>
          <sphereGeometry args={[0.18, 14, 14]} />
          <meshStandardMaterial color="#d7eef8" emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
      {kind === 'bed' && (
        <mesh>
          <boxGeometry args={[0.42, 0.12, 0.26]} />
          <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
      {kind === 'kitchen' && (
        <mesh>
          <cylinderGeometry args={[0.16, 0.14, 0.2, 12]} />
          <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
      {kind === 'star' && (
        <mesh>
          <octahedronGeometry args={[0.18, 0]} />
          <meshStandardMaterial color={color} emissive={emissive} emissiveIntensity={intensity} />
        </mesh>
      )}
    </group>
  )
}

function Burst({ color }: { color: string }) {
  const ref = useRef<Group>(null)
  const bits = useMemo(() => Array.from({ length: 14 }, (_, index) => ({
    x: (Math.random() - 0.5) * 1.5,
    y: Math.random() * 1.5 + 0.2,
    z: (Math.random() - 0.5) * 1.1,
    size: 0.035 + Math.random() * 0.045,
    color: index % 3 === 0 ? '#ffe08a' : index % 3 === 1 ? '#fffaf2' : color,
  })), [color])
  const born = useRef<number | null>(null)
  useFrame(({ clock }) => {
    if (!ref.current) return
    if (born.current === null) born.current = clock.elapsedTime
    const life = Math.min((clock.elapsedTime - born.current) / 0.9, 1)
    ref.current.children.forEach((child, index) => {
      const bit = bits[index]
      if (!bit) return
      child.position.set(bit.x * life, bit.y * life - life * life * 0.7, bit.z * life)
      const mesh = child as Mesh
      const material = mesh.material as MeshStandardMaterial
      material.opacity = 1 - life
    })
  })
  return (
    <group ref={ref}>
      {bits.map((bit, index) => (
        <mesh key={index}>
          <octahedronGeometry args={[bit.size, 0]} />
          <meshStandardMaterial color={bit.color} transparent opacity={1} />
        </mesh>
      ))}
    </group>
  )
}

function arcPosition(index: number, count: number): [number, number, number] {
  if (count <= 1) return [0, 1.48, -0.15]
  const t = index / (count - 1)
  const x = (t - 0.5) * Math.min(2.3, 0.72 * count)
  const y = 1.32 + Math.sin(t * Math.PI) * 0.2
  return [x, y, -0.15]
}

function charmKind(name: string): string {
  const value = name.toLowerCase()
  if (value.includes('bed')) return 'bed'
  if (value.includes('bath')) return 'bath'
  if (value.includes('kitchen') || value.includes('living')) return 'kitchen'
  if (value.includes('litter') || value.includes('cat')) return 'litter'
  if (value.includes('laundry')) return 'laundry'
  return 'star'
}

function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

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
