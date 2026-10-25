import { useState, useEffect } from 'react'
import statusData from './status.json'
import type { PipBot, PipTownStatusData } from './types.ts'
import type { MessageAddressee } from '../types.ts'
import { PipTownCanvas } from './PipTownCanvas.tsx'
import { PipTownSheet } from './PipTownSheet.tsx'
import { getChicagoTimeDetails, type ChicagoTimeDetails, isPipTownHousehold } from './timeAndGate.ts'
import { soundEngine } from './audio.ts'
import { applyHandled, loadHandledSet, markHandledInSet, saveHandledSet } from './handled.ts'
import { markHouseholdBotHandled } from './householdTown.ts'

interface PipTownViewProps {
  householdBots?: PipBot[]
  householdId?: string | null
  currentPersonId?: string | null
  onSendMessage?: (text: string, addressee: MessageAddressee) => Promise<{ ok: boolean; error?: string } | void> | void
  sendMessage?: (personId: string, text: string, addressee?: MessageAddressee) => void | string | Promise<void | string>
}

export function PipTownView({
  householdBots,
  householdId,
  currentPersonId,
  onSendMessage,
  sendMessage,
}: PipTownViewProps) {
  const [handledSet, setHandledSet] = useState<Set<string>>(() => loadHandledSet())

  // Use householdBots if provided (for custom households); otherwise fallback to bundled status.json for Hilltop
  const rawBots: PipBot[] =
    householdBots && householdBots.length > 0
      ? householdBots
      : (statusData as PipTownStatusData).bots

  const bots: PipBot[] = applyHandled(rawBots, handledSet)

  const [selectedBotId, setSelectedBotId] = useState<string | null>(null)
  const selectedBot = selectedBotId ? (bots.find((b) => b.id === selectedBotId) ?? null) : null
  const [isAskMode, setIsAskMode] = useState(false)
  const [soundOn, setSoundOn] = useState(soundEngine.isEnabled())
  const [timeInfo, setTimeInfo] = useState<ChicagoTimeDetails>(() => getChicagoTimeDetails())

  // Keep Chicago time indicator updated once per second
  useEffect(() => {
    const timer = setInterval(() => {
      setTimeInfo(getChicagoTimeDetails())
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const handleSelectBot = (bot: PipBot, isAsk = false) => {
    setSelectedBotId(bot.id)
    setIsAskMode(isAsk)
  }

  const handleToggleSound = () => {
    const next = soundEngine.toggle()
    setSoundOn(next)
  }

  const handleMarkHandled = async (bot: PipBot): Promise<{ ok: boolean; error?: string }> => {
    const prevSet = handledSet
    const nextSet = markHandledInSet(handledSet, bot.id, bot.ask)

    // 1. Instantly update local state optimistically
    setHandledSet(nextSet)

    // 2. Hilltop household uses bundled status.json, persist to localStorage set
    if (isPipTownHousehold(householdId)) {
      saveHandledSet(nextSet)
      return { ok: true }
    }

    // 3. Other households persist to Supabase piptown_status
    if (householdId) {
      const charIdentifier = bot.characterId || bot.id
      const res = await markHouseholdBotHandled(householdId, charIdentifier)
      if (!res.ok) {
        // Roll back optimistic state on error
        setHandledSet(prevSet)
        return { ok: false, error: res.error || 'Failed to update status on server.' }
      }
      // On success, also save to localStorage set
      saveHandledSet(nextSet)
      return { ok: true }
    }

    saveHandledSet(nextSet)
    return { ok: true }
  }

  const needsGageBots = bots.filter((b) => b.needsGage)

  return (
    <div
      className="piptown-container"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '14px',
        paddingBottom: 'calc(var(--tabbar-clear) + 16px)',
      }}
    >
      {/* Top HUD: Time & Atmosphere in Chicago + Compact Sound Toggle + Asks Badge */}
      <div
        className="piptown-hud"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '8px',
          padding: '8px 12px',
          borderRadius: '16px',
          background: 'var(--card)',
          border: '1px solid var(--line)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '1.2rem' }}>
            {timeInfo.isNight ? '🌙' : timeInfo.period === 'dawn' ? '🌅' : timeInfo.period === 'dusk' ? '🌇' : '☀️'}
          </span>
          <div>
            <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--ink)' }}>
              {timeInfo.timeString}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--soft)' }}>
              {timeInfo.periodLabel} in Pip Town
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          {needsGageBots.length > 0 && (
            <button
              type="button"
              className="pill"
              onClick={() => handleSelectBot(needsGageBots[0], true)}
              style={{
                background: '#fff2e8',
                color: '#d35400',
                border: '1px solid #ffa502',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '4px',
                padding: '4px 10px',
              }}
            >
              <span>⚠️</span>
              <span>{needsGageBots.length} Ask{needsGageBots.length > 1 ? 's' : ''} for Gage</span>
            </button>
          )}

          {/* Compact Sound Toggle Icon Button (No wrapping text; sound OFF by default) */}
          <button
            type="button"
            className="icon-btn"
            onClick={handleToggleSound}
            aria-label={soundOn ? 'Sound is on, click to mute' : 'Sound is off, click to enable'}
            title={soundOn ? 'Sound is ON (click to mute)' : 'Sound is OFF (click to enable)'}
            style={{
              width: '32px',
              height: '32px',
              minWidth: '32px',
              borderRadius: '999px',
              fontSize: '1rem',
              display: 'grid',
              placeItems: 'center',
              border: '1px solid var(--line)',
              background: soundOn ? '#e8f5e9' : 'transparent',
              color: soundOn ? '#2e7d32' : 'var(--soft)',
              padding: 0,
              cursor: 'pointer',
            }}
          >
            <span>{soundOn ? '🔊' : '🔇'}</span>
          </button>
        </div>
      </div>

      {/* Main Pixel Canvas Village */}
      <PipTownCanvas
        bots={bots}
        onSelectBot={handleSelectBot}
        selectedBotId={selectedBot?.id}
      />

      <p
        style={{
          margin: '0 auto',
          fontSize: '0.75rem',
          color: 'var(--soft)',
          textAlign: 'center',
        }}
      >
        👈 Pan horizontally to explore · Tap any bot or Gage&apos;s door to inspect 👉
      </p>

      {/* Bot Roster Quick Directory */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: '8px',
          marginTop: '6px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.78rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--soft)' }}>
            Bots of Pip Town ({bots.length})
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))',
            gap: '8px',
          }}
        >
          {bots.map((bot) => (
            <button
              key={bot.id}
              type="button"
              onClick={() => handleSelectBot(bot, bot.needsGage)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '8px 10px',
                borderRadius: '12px',
                background: bot.needsGage ? '#fff9e6' : 'var(--card)',
                border: `1px solid ${bot.needsGage ? '#ffa502' : 'var(--line)'}`,
                cursor: 'pointer',
                textAlign: 'left',
                position: 'relative',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '4px' }}>
                <strong style={{ fontSize: '0.82rem', color: 'var(--ink)' }}>{bot.name}</strong>
                {bot.needsGage && <span style={{ fontSize: '0.75rem' }}>⚠️</span>}
                {bot.overnight && !bot.needsGage && <span style={{ fontSize: '0.75rem' }}>🌙</span>}
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--soft)', marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', width: '100%' }}>
                {bot.activity}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Bot Details & Ask Bottom Sheet */}
      <PipTownSheet
        key={selectedBotId ?? 'none'}
        bot={selectedBot}
        open={selectedBot !== null}
        onClose={() => setSelectedBotId(null)}
        isAskMode={isAskMode}
        householdId={householdId}
        currentPersonId={currentPersonId}
        onSendMessage={onSendMessage}
        sendMessage={sendMessage}
        onMarkHandled={handleMarkHandled}
      />
    </div>
  )
}
