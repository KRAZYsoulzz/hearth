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
  const gap = count <= 3 ? 0.98 : 0.74
  const x = -((count - 1) * gap) / 2 + index * gap
  const headR = kid ? 0.4 : 0.33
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
  const eyeR = kid ? 0.09 : 0.072
  const eyeX = kid ? 0.13 : 0.105
  const eyeY = kid ? 0.035 : 0.02
  const eyeZ = faceZ(headR, eyeX, eyeY) + eyeR * 0.35
  const smileY = -headR * 0.34
  const cheekX = headR * 0.5
  const cheekY = -headR * 0.12
  return (
    <group ref={group} position={[x, 0, 0.22]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <circleGeometry args={[kid ? 0.2 : 0.24, 14]} />
        <meshBasicMaterial color="#e7c4a4" transparent opacity={0.45} />
      </mesh>
      <group scale={kid ? 0.9 : 1}>
        <mesh position={[0, kid ? 0.3 : 0.34, 0]} scale={kid ? [0.32, 0.26, 0.28] : [0.4, 0.34, 0.34]}>
          <sphereGeometry args={[0.5, 12, 10]} />
          <meshStandardMaterial color={person.color} roughness={0.58} />
        </mesh>
        <mesh position={[-0.2, 0.32, 0.02]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#ffe7d4" roughness={0.55} />
        </mesh>
        <mesh position={[0.2, 0.32, 0.02]}>
          <sphereGeometry args={[0.055, 8, 8]} />
          <meshStandardMaterial color="#ffe7d4" roughness={0.55} />
        </mesh>
        <group position={[0, kid ? 0.86 : 0.8, 0]}>
          <mesh>
            <sphereGeometry args={[headR * 1.02, 14, 12]} />
            <meshStandardMaterial color={hairColor(person.avatar)} roughness={0.78} />
          </mesh>
          <mesh position={[0, -headR * 0.12, headR * 0.48]} scale={[0.96, 0.78, 0.72]}>
            <sphereGeometry args={[headR * 0.8, 14, 12]} />
            <meshStandardMaterial color="#ffe8d6" roughness={0.5} />
          </mesh>
          <Hair avatar={person.avatar} color={hairColor(person.avatar)} accent={person.color} headR={headR} />
          <group ref={eyes} position={[0, eyeY, eyeZ]}>
            <Eye x={-eyeX} r={eyeR} />
            <Eye x={eyeX} r={eyeR} />
          </group>
          {person.avatar === 'gage' && <Glasses span={eyeX} r={eyeR + 0.018} y={eyeY} z={eyeZ + eyeR * 0.55} />}
          <mesh position={[0, -headR * 0.06, faceZ(headR, 0, -headR * 0.06) + 0.012]}>
            <sphereGeometry args={[0.018, 6, 6]} />
            <meshStandardMaterial color="#f0c2ae" />
          </mesh>
          <mesh position={[0, smileY, faceZ(headR, 0, smileY) + 0.02]} rotation={[0, 0, Math.PI]} scale={[1, 0.55, 1]}>
            <torusGeometry args={[kid ? 0.09 : 0.072, 0.015, 6, 14, Math.PI]} />
            <meshBasicMaterial color="#e08980" />
          </mesh>
          <mesh position={[-cheekX, cheekY, faceZ(headR, cheekX, cheekY) + 0.01]}>
            <sphereGeometry args={[kid ? 0.058 : 0.046, 8, 8]} />
            <meshBasicMaterial color="#f6a8b5" transparent opacity={0.9} />
          </mesh>
          <mesh position={[cheekX, cheekY, faceZ(headR, cheekX, cheekY) + 0.01]}>
            <sphereGeometry args={[kid ? 0.058 : 0.046, 8, 8]} />
            <meshBasicMaterial color="#f6a8b5" transparent opacity={0.9} />
          </mesh>
        </group>
      </group>
    </group>
  )
}

function Eye({ x, r }: { x: number; r: number }) {
  return (
    <group position={[x, 0, 0]}>
      <mesh>
        <sphereGeometry args={[r, 10, 8]} />
        <meshBasicMaterial color="#fffaf6" />
      </mesh>
      <mesh position={[r * 0.12, -r * 0.02, r * 0.62]}>
        <sphereGeometry args={[r * 0.48, 8, 8]} />
        <meshBasicMaterial color="#3a2a24" />
      </mesh>
      <mesh position={[r * 0.36, r * 0.28, r * 0.78]}>
        <sphereGeometry args={[r * 0.2, 6, 6]} />
        <meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>
  )
}

function faceZ(headR: number, x: number, y: number): number {
  return Math.sqrt(Math.max(headR * headR - x * x - y * y, 0.0004))
}

function Glasses({ span, r, y, z }: { span: number; r: number; y: number; z: number }) {
  return (
    <group position={[0, y, z]}>
      <mesh position={[-span, 0, 0]} rotation={[0.2, 0, 0]}>
        <torusGeometry args={[r, 0.01, 6, 12]} />
        <meshStandardMaterial color="#4a342c" />
      </mesh>
      <mesh position={[span, 0, 0]} rotation={[0.2, 0, 0]}>
        <torusGeometry args={[r, 0.01, 6, 12]} />
        <meshStandardMaterial color="#4a342c" />
      </mesh>
      <mesh>
        <boxGeometry args={[span * 0.45, 0.012, 0.012]} />
        <meshStandardMaterial color="#4a342c" />
      </mesh>
    </group>
  )
}

function Hair({ avatar, color, accent, headR }: { avatar: AvatarId; color: string; accent: string; headR: number }) {
  const fluff = { color, roughness: 0.78 }
  return (
    <group>
      <mesh position={[0, headR * 0.62, headR * 0.02]} scale={[1.15, 0.72, 1.12]}>
        <sphereGeometry args={[headR * 0.95, 14, 12]} />
        <meshStandardMaterial {...fluff} />
      </mesh>
      <mesh position={[0, headR * 0.12, -headR * 0.58]} scale={[1.08, 0.95, 0.82]}>
        <sphereGeometry args={[headR * 0.88, 12, 10]} />
        <meshStandardMaterial {...fluff} />
      </mesh>
      <mesh position={[0, headR * 0.5, headR * 0.92]} scale={[1.4, 0.26, 0.4]}>
        <sphereGeometry args={[headR * 0.7, 12, 8]} />
        <meshStandardMaterial {...fluff} />
      </mesh>
      <mesh position={[-headR * 1.02, -headR * 0.22, headR * 0.02]} scale={[0.78, 1.2, 0.82]}>
        <sphereGeometry args={[headR * 0.58, 10, 8]} />
        <meshStandardMaterial {...fluff} />
      </mesh>
      <mesh position={[headR * 1.02, -headR * 0.22, headR * 0.02]} scale={[0.78, 1.2, 0.82]}>
        <sphereGeometry args={[headR * 0.58, 10, 8]} />
        <meshStandardMaterial {...fluff} />
      </mesh>
      {avatar === 'alexa' && (
        <mesh position={[0, headR * 1.28, -headR * 0.02]}>
          <sphereGeometry args={[headR * 0.42, 12, 10]} />
          <meshStandardMaterial {...fluff} />
        </mesh>
      )}
      {avatar === 'lilah' && (
        <>
          <mesh position={[-headR * 1.15, -headR * 0.55, 0.02]}>
            <sphereGeometry args={[headR * 0.4, 10, 8]} />
            <meshStandardMaterial {...fluff} />
          </mesh>
          <mesh position={[headR * 1.15, -headR * 0.55, 0.02]}>
            <sphereGeometry args={[headR * 0.4, 10, 8]} />
            <meshStandardMaterial {...fluff} />
          </mesh>
          <mesh position={[headR * 0.95, -headR * 0.15, headR * 0.2]} scale={[1.5, 0.72, 0.45]}>
            <sphereGeometry args={[headR * 0.16, 8, 8]} />
            <meshStandardMaterial color={accent} />
          </mesh>
          <mesh position={[headR * 1.28, -headR * 0.15, headR * 0.2]} scale={[1.5, 0.72, 0.45]}>
            <sphereGeometry args={[headR * 0.16, 8, 8]} />
            <meshStandardMaterial color={accent} />
          </mesh>
        </>
      )}
      {avatar === 'bear' && (
        <>
          <mesh position={[-headR * 0.62, headR * 0.78, 0]}><sphereGeometry args={[headR * 0.28, 8, 8]} /><meshStandardMaterial color={accent} /></mesh>
          <mesh position={[headR * 0.62, headR * 0.78, 0]}><sphereGeometry args={[headR * 0.28, 8, 8]} /><meshStandardMaterial color={accent} /></mesh>
          <mesh position={[-headR * 0.62, headR * 0.78, headR * 0.1]}><sphereGeometry args={[headR * 0.14, 8, 8]} /><meshStandardMaterial color="#f4b8c4" /></mesh>
          <mesh position={[headR * 0.62, headR * 0.78, headR * 0.1]}><sphereGeometry args={[headR * 0.14, 8, 8]} /><meshStandardMaterial color="#f4b8c4" /></mesh>
        </>
      )}
      {avatar === 'cat' && (
        <>
          <mesh position={[-headR * 0.48, headR * 0.85, 0]} rotation={[0, 0, 0.4]}><coneGeometry args={[headR * 0.22, headR * 0.36, 8]} /><meshStandardMaterial color={accent} /></mesh>
          <mesh position={[headR * 0.48, headR * 0.85, 0]} rotation={[0, 0, -0.4]}><coneGeometry args={[headR * 0.22, headR * 0.36, 8]} /><meshStandardMaterial color={accent} /></mesh>
        </>
      )}
      {avatar === 'star' && (
        <mesh position={[0, headR * 1.15, 0]}><octahedronGeometry args={[headR * 0.28, 0]} /><meshStandardMaterial color="#ffd56a" /></mesh>
      )}
      {avatar === 'flower' && (
        <mesh position={[0, headR * 1.12, 0]}><sphereGeometry args={[headR * 0.22, 8, 8]} /><meshStandardMaterial color="#f4a3c2" /></mesh>
      )}
      {avatar === 'sun' && (
        <mesh position={[0, headR * 0.15, -headR * 0.05]}><torusGeometry args={[headR * 1.25, headR * 0.08, 6, 14]} /><meshStandardMaterial color="#ffd56a" /></mesh>
      )}
      {avatar === 'sprout' && (
        <mesh position={[0, headR * 1.15, 0]}><sphereGeometry args={[headR * 0.22, 8, 8]} /><meshStandardMaterial color="#7dae6e" /></mesh>
      )}
    </group>
  )
}

function hairColor(avatar: AvatarId): string {
  if (avatar === 'gage') return '#4a342c'
  if (avatar === 'alexa') return '#6b3828'
  if (avatar === 'lilah') return '#e0a56a'
  if (avatar === 'sprout') return '#3f6e52'
  if (avatar === 'sun' || avatar === 'star') return '#c9845a'
  return '#8a5a3c'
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
