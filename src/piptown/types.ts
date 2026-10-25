export interface PipBot {
  id: string
  characterId?: string
  name: string
  place: string
  activity: string
  status: string
  needsGage: boolean
  ask: string | null
  overnight: boolean
  look?: string | null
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
