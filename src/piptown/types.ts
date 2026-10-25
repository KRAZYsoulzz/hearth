export interface PipBot {
  id: string
  name: string
  place: string
  activity: string
  status: string
  needsGage: boolean
  ask: string | null
  overnight: boolean
}

export interface PipTownStatusData {
  updatedAt: string
  bots: PipBot[]
}

export interface HitBox {
  id: string
  x: number
  y: number
  w: number
  h: number
  bot: PipBot
  isFrontDoorSign?: boolean
}
