import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { AdaptiveDpr, Float } from '@react-three/drei'
import type { Group, Mesh, MeshStandardMaterial } from 'three'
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
  const eyeY = 0.008
  const eyeX = 0.048
  return (
    <group ref={group} position={[x, 0, 0.22]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[kid ? 0.16 : 0.22, 14]} />
        <meshBasicMaterial color="#e7c4a4" transparent opacity={0.45} />
      </mesh>
      <group scale={kid ? 0.78 : 1}>
        <MiiBody shirt={person.color} skin={look.skin} />
        <group position={[0, 1.05, 0]}>
          <mesh scale={[1, 1.16, 0.92]}>
            <sphereGeometry args={[0.145, 18, 14]} />
            <meshStandardMaterial color={look.skin} roughness={0.94} metalness={0} />
          </mesh>
          <MiiHair avatar={person.avatar} shirt={person.color} hair={look.hair} hair2={look.hair2} />
          <Brow x={-0.046} y={0.062} color={look.brow} tilt={0.22} />
          <Brow x={0.046} y={0.062} color={look.brow} tilt={-0.22} />
          <group ref={eyes} position={[0, eyeY, 0]}>
            <MiiEye x={-eyeX} z={faceDepth(eyeX, eyeY) + 0.008} iris={look.iris} big={kid} />
            <MiiEye x={eyeX} z={faceDepth(eyeX, eyeY) + 0.008} iris={look.iris} big={kid} />
          </group>
          <mesh position={[0, -0.02, faceDepth(0, -0.02) + 0.006]}>
            <sphereGeometry args={[0.012, 8, 6]} />
            <meshStandardMaterial color={look.nose} roughness={0.92} />
          </mesh>
          {person.avatar === 'alexa' && <NoseStud />}
          {person.avatar === 'alexa' && <Freckles />}
          {person.avatar === 'gage' && <Beard />}
          <mesh position={[0, kid ? -0.062 : -0.05, faceDepth(0, kid ? -0.062 : -0.05) + 0.012]} rotation={[0.25, 0, Math.PI]} scale={kid ? [1.15, 0.85, 1] : [0.72, 0.55, 1]}>
            <torusGeometry args={[0.04, kid ? 0.007 : 0.005, 5, 10, Math.PI]} />
            <meshBasicMaterial color={kid ? '#c45d58' : '#a85a52'} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

function MiiBody({ shirt, skin }: { shirt: string; skin: string }) {
  return (
    <group>
      <mesh position={[-0.08, 0.18, 0]}>
        <cylinderGeometry args={[0.045, 0.05, 0.28, 8]} />
        <meshStandardMaterial color="#5c534c" roughness={0.96} />
      </mesh>
      <mesh position={[0.08, 0.18, 0]}>
        <cylinderGeometry args={[0.045, 0.05, 0.28, 8]} />
        <meshStandardMaterial color="#5c534c" roughness={0.96} />
      </mesh>
      <mesh position={[-0.08, 0.05, 0.02]} scale={[1, 0.5, 1.4]}>
        <sphereGeometry args={[0.055, 8, 6]} />
        <meshStandardMaterial color="#3f3a36" roughness={1} />
      </mesh>
      <mesh position={[0.08, 0.05, 0.02]} scale={[1, 0.5, 1.4]}>
        <sphereGeometry args={[0.055, 8, 6]} />
        <meshStandardMaterial color="#3f3a36" roughness={1} />
      </mesh>
      <mesh position={[0, 0.56, 0]} scale={[1.45, 1.25, 0.95]}>
        <sphereGeometry args={[0.22, 16, 12]} />
        <meshStandardMaterial color={shirt} roughness={0.92} metalness={0} />
      </mesh>
      <mesh position={[0, 0.86, 0]}>
        <cylinderGeometry args={[0.045, 0.055, 0.1, 8]} />
        <meshStandardMaterial color={skin} roughness={0.94} />
      </mesh>
      <Arm side={-1} skin={skin} />
      <Arm side={1} skin={skin} />
    </group>
  )
}

function Arm({ side, skin }: { side: -1 | 1; skin: string }) {
  return (
    <group position={[side * 0.32, 0.66, 0]} rotation={[0.15, 0, side * -0.12]}>
      <mesh position={[0, -0.13, 0]}>
        <cylinderGeometry args={[0.032, 0.038, 0.24, 7]} />
        <meshStandardMaterial color={skin} roughness={0.94} />
      </mesh>
      <mesh position={[0, -0.26, 0.02]}>
        <sphereGeometry args={[0.042, 8, 6]} />
        <meshStandardMaterial color={skin} roughness={0.94} />
      </mesh>
    </group>
  )
}

function MiiEye({ x, z, iris, big }: { x: number; z: number; iris: string; big: boolean }) {
  const r = big ? 0.03 : 0.024
  return (
    <group position={[x, 0, z]}>
      <mesh scale={[0.85, 1.2, 0.4]}>
        <sphereGeometry args={[r, 10, 8]} />
        <meshBasicMaterial color="#fffdfb" />
      </mesh>
      <mesh position={[0, 0, r * 0.22]} scale={[0.8, 1.05, 0.4]}>
        <sphereGeometry args={[r * 0.62, 8, 6]} />
        <meshBasicMaterial color={iris} />
      </mesh>
      <mesh position={[0, 0, r * 0.4]}>
        <sphereGeometry args={[r * 0.28, 6, 6]} />
        <meshBasicMaterial color="#2c1c14" />
      </mesh>
    </group>
  )
}

function Brow({ x, y, color, tilt }: { x: number; y: number; color: string; tilt: number }) {
  return (
    <mesh position={[x, y, faceDepth(Math.abs(x), y) + 0.01]} rotation={[0.3, 0, tilt]}>
      <boxGeometry args={[0.046, 0.008, 0.01]} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  )
}

function faceDepth(x: number, y: number): number {
  const rx = 0.145
  const ry = 0.168
  const rz = 0.133
  const inside = 1 - (x * x) / (rx * rx) - (y * y) / (ry * ry)
  return Math.sqrt(Math.max(inside, 0.05)) * rz
}

function Beard() {
  return (
    <group>
      <mesh position={[0, -0.12, 0.09]} scale={[1.15, 0.62, 0.7]}>
        <sphereGeometry args={[0.1, 12, 10]} />
        <meshStandardMaterial color="#8d4e38" roughness={1} />
      </mesh>
      <mesh position={[0, -0.02, 0.135]} scale={[1, 0.32, 0.45]}>
        <sphereGeometry args={[0.05, 8, 6]} />
        <meshStandardMaterial color="#8d4e38" roughness={1} />
      </mesh>
      <mesh position={[-0.162, -0.01, 0.05]}>
        <sphereGeometry args={[0.012, 6, 6]} />
        <meshStandardMaterial color="#f4f1ec" roughness={0.4} metalness={0.2} />
      </mesh>
      <mesh position={[0.162, -0.01, 0.05]}>
        <sphereGeometry args={[0.012, 6, 6]} />
        <meshStandardMaterial color="#f4f1ec" roughness={0.4} metalness={0.2} />
      </mesh>
    </group>
  )
}

function NoseStud() {
  return (
    <mesh position={[0.016, -0.03, faceDepth(0.016, -0.03) + 0.01]}>
      <sphereGeometry args={[0.007, 6, 6]} />
      <meshStandardMaterial color="#c2b39a" roughness={0.35} metalness={0.25} />
    </mesh>
  )
}

function Freckles() {
  const dots: [number, number][] = [[-0.055, -0.005], [-0.042, -0.02], [-0.064, -0.022], [0.055, -0.005], [0.042, -0.02], [0.064, -0.022]]
  return (
    <group>
      {dots.map(([x, y]) => (
        <mesh key={`${x}${y}`} position={[x, y, faceDepth(Math.abs(x), y) + 0.006]}>
          <sphereGeometry args={[0.005, 5, 4]} />
          <meshBasicMaterial color="#d29778" />
        </mesh>
      ))}
    </group>
  )
}

function MiiHair({ avatar, shirt, hair, hair2 }: { avatar: AvatarId; shirt: string; hair: string; hair2: string }) {
  return (
    <group>
      <mesh position={[0, 0.07, -0.07]} scale={[1.08, 0.78, 0.78]}>
        <sphereGeometry args={[0.185, 14, 12]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[0, 0.01, -0.1]} scale={[1.08, 1.05, 0.62]}>
        <sphereGeometry args={[0.16, 12, 10]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      {avatar === 'gage' && <GageHair hair={hair} hair2={hair2} />}
      {avatar === 'alexa' && <AlexaHair hair={hair} hair2={hair2} />}
      {avatar === 'lilah' && <LilahHair hair={hair} hair2={hair2} shirt={shirt} />}
      {avatar !== 'gage' && avatar !== 'alexa' && avatar !== 'lilah' && (
        <mesh position={[0, 0.07, 0.09]} scale={[1.15, 0.28, 0.4]}>
          <sphereGeometry args={[0.1, 10, 8]} />
          <meshStandardMaterial color={hair} roughness={1} />
        </mesh>
      )}
      {avatar === 'bear' && <BearEars />}
      {avatar === 'cat' && <CatEars />}
      {avatar === 'star' && <mesh position={[0, 0.2, 0]}><octahedronGeometry args={[0.05, 0]} /><meshStandardMaterial color="#ffd56a" roughness={1} /></mesh>}
      {avatar === 'flower' && <mesh position={[0, 0.19, 0.03]}><sphereGeometry args={[0.04, 8, 6]} /><meshStandardMaterial color="#f4a3c2" roughness={1} /></mesh>}
      {avatar === 'sun' && <mesh position={[0, 0.02, -0.02]}><torusGeometry args={[0.22, 0.016, 6, 14]} /><meshStandardMaterial color="#ffd56a" roughness={1} /></mesh>}
      {avatar === 'sprout' && <mesh position={[0, 0.2, 0]}><sphereGeometry args={[0.035, 8, 6]} /><meshStandardMaterial color="#7dae6e" roughness={1} /></mesh>}
    </group>
  )
}

function GageHair({ hair, hair2 }: { hair: string; hair2: string }) {
  return (
    <group>
      <mesh position={[0, 0.145, -0.01]} scale={[0.95, 0.5, 0.8]}>
        <sphereGeometry args={[0.12, 12, 8]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[0, 0.07, 0.09]} scale={[1.25, 0.28, 0.36]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[-0.145, 0.04, -0.01]} scale={[0.32, 0.38, 0.5]}>
        <sphereGeometry args={[0.08, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={1} />
      </mesh>
      <mesh position={[0.145, 0.04, -0.01]} scale={[0.32, 0.38, 0.5]}>
        <sphereGeometry args={[0.08, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={1} />
      </mesh>
    </group>
  )
}

function AlexaHair({ hair, hair2 }: { hair: string; hair2: string }) {
  const curls: [number, number, number, number][] = [
    [-0.18, 0.0, 0.08, 0.07],
    [-0.22, -0.14, 0.1, 0.078],
    [-0.2, -0.3, 0.1, 0.075],
    [-0.16, -0.46, 0.09, 0.07],
    [-0.13, -0.62, 0.08, 0.062],
    [-0.1, -0.76, 0.06, 0.055],
  ]
  return (
    <group>
      <mesh position={[0, 0.16, -0.06]}>
        <sphereGeometry args={[0.06, 10, 8]} />
        <meshStandardMaterial color={hair2} roughness={1} />
      </mesh>
      <mesh position={[0, 0.07, 0.1]} scale={[1.25, 0.34, 0.4]}>
        <sphereGeometry args={[0.095, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      {curls.map(([x, y, z, r]) => (
        <mesh key={`l${y}`} position={[x, y, z]}>
          <sphereGeometry args={[r, 8, 6]} />
          <meshStandardMaterial color={y < -0.35 ? hair2 : hair} roughness={1} />
        </mesh>
      ))}
      {curls.map(([x, y, z, r]) => (
        <mesh key={`r${y}`} position={[-x, y, z]}>
          <sphereGeometry args={[r, 8, 6]} />
          <meshStandardMaterial color={y < -0.35 ? hair2 : hair} roughness={1} />
        </mesh>
      ))}
    </group>
  )
}

function LilahHair({ hair, hair2, shirt }: { hair: string; hair2: string; shirt: string }) {
  return (
    <group>
      <mesh position={[0.035, 0.08, 0.095]} scale={[1.1, 0.32, 0.36]} rotation={[0, 0, -0.25]}>
        <sphereGeometry args={[0.1, 10, 8]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[-0.08, -0.28, 0.05]} scale={[0.28, 3.4, 0.32]} rotation={[0.15, 0, 0.08]}>
        <sphereGeometry args={[0.1, 8, 6]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[-0.05, -0.22, 0.08]} scale={[0.22, 2.8, 0.26]} rotation={[-0.1, 0, -0.12]}>
        <sphereGeometry args={[0.09, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={1} />
      </mesh>
      <mesh position={[0.1, -0.3, 0.05]} scale={[0.32, 3.6, 0.34]} rotation={[0.1, 0, -0.06]}>
        <sphereGeometry args={[0.1, 8, 6]} />
        <meshStandardMaterial color={hair} roughness={1} />
      </mesh>
      <mesh position={[0.06, -0.18, 0.09]} scale={[0.24, 2.6, 0.28]} rotation={[0, 0, 0.1]}>
        <sphereGeometry args={[0.085, 8, 6]} />
        <meshStandardMaterial color={hair2} roughness={1} />
      </mesh>
      <mesh position={[-0.04, 0.145, 0.07]} rotation={[0, 0, 0.5]} scale={[1.3, 0.55, 0.3]}>
        <sphereGeometry args={[0.02, 6, 6]} />
        <meshStandardMaterial color={shirt} roughness={0.85} />
      </mesh>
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

function miiLook(avatar: AvatarId): { skin: string; iris: string; hair: string; hair2: string; brow: string; nose: string } {
  if (avatar === 'gage') return { skin: '#e0c2a0', iris: '#6f5834', hair: '#3a2a22', hair2: '#5a4538', brow: '#3a2a22', nose: '#c4a07c' }
  if (avatar === 'alexa') return { skin: '#f4d0bc', iris: '#5c3a28', hair: '#7a4030', hair2: '#623628', brow: '#5e3228', nose: '#e0b09a' }
  if (avatar === 'lilah') return { skin: '#f7d5c4', iris: '#8d5a32', hair: '#e2a56c', hair2: '#c98450', brow: '#c98450', nose: '#e8b8a4' }
  if (avatar === 'sprout') return { skin: '#f0c8b0', iris: '#5c4034', hair: '#3f6e52', hair2: '#3f6e52', brow: '#3f6e52', nose: '#d7b09a' }
  if (avatar === 'sun' || avatar === 'star') return { skin: '#f0c8b0', iris: '#5c4034', hair: '#c9845a', hair2: '#c9845a', brow: '#8a5a3c', nose: '#d7b09a' }
  return { skin: '#f0c8b0', iris: '#5c4034', hair: '#6b4a32', hair2: '#6b4a32', brow: '#5c4034', nose: '#d7b09a' }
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
