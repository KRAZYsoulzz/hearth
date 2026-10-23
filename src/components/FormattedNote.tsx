import React from 'react'

export interface NoteBlock {
  type: 'header' | 'bullet' | 'check' | 'paragraph'
  text?: string
  items?: (string | { checked: boolean; text: string })[]
}

const SECTION_EMOJIS = [
  '📅', '🗓️', '🍽️', '🍽', '🧹', '⚠️', '💡', '🔮', '⭐', '🔔', '📌', '☀️', '☕', '🌅', '🌙', '🍳', '🥗', '🧺', '👀', '⏰'
]

const KNOWN_SECTION_PATTERNS: { regex: RegExp; emoji: string }[] = [
  { regex: /^(?:today'?s\s+)?(?:schedule|plans?|events?|calendar|agenda)(?:\b.*)?$/i, emoji: '📅' },
  { regex: /^(?:today'?s\s+)?chores?(?:\b.*)?$/i, emoji: '🧹' },
  { regex: /^(?:dinner(?:\s+tonight)?|meals?|tonight'?s\s+dinner|on\s+the\s+menu)(?:\b.*)?$/i, emoji: '🍽️' },
  { regex: /^(?:looking\s+ahead(?:\s+to\s+tomorrow)?|tomorrow(?:'?s\s+preview)?|heads[- ]?up(?:\s+for\s+tomorrow)?)(?:\b.*)?$/i, emoji: '👀' },
  { regex: /^(?:reminders?|don'?t\s+forget)(?:\b.*)?$/i, emoji: '⏰' },
  { regex: /^(?:conflicts?|overlaps?)(?:\b.*)?$/i, emoji: '⚠️' },
]

function matchKnownSection(line: string): string | null {
  const cleaned = line
    .replace(/^#+\s*/, '')
    .replace(/^\*\*|\*\*$/g, '')
    .replace(/:$/, '')
    .trim()
  if (!cleaned || cleaned.length > 75 || /[.!?]$/.test(cleaned)) return null
  for (const item of KNOWN_SECTION_PATTERNS) {
    if (item.regex.test(cleaned)) {
      return `${item.emoji} ${cleaned}`
    }
  }
  return null
}

export function parseNoteBody(raw: string, title?: string): NoteBlock[] {
  if (!raw || typeof raw !== 'string') return []

  let text = raw.trim()

  // Ensure newlines before section emoji headers if preceded by non-whitespace
  for (const emoji of SECTION_EMOJIS) {
    const regex = new RegExp(`(?<=\\S)\\s*(${emoji})`, 'gu')
    text = text.replace(regex, '\n\n$1')
  }

  // Ensure newlines before plain-text section headers if glued after punctuation
  text = text.replace(
    /(?<=[.!?])\s+(?=(?:Schedule|Today'?s Plans?|Chores|Dinner(?:\s+Tonight)?|Looking ahead to tomorrow|Heads[- ]?Up(?:\s+for\s+Tomorrow)?)\b)/gi,
    '\n\n'
  )

  // Ensure newlines before bullet items: •, *, or checkboxes: ☐, ☑, ✓, [ ]
  text = text.replace(/(?<=\S)\s*([•*]|[☐☑✓]|\[\s?\])/gu, '\n$1')

  // If a closing parenthesis is followed by concluding sentences like "No conflicts today."
  text = text.replace(
    /(?<=\))\s+(?=(?:No conflicts|No overlaps|Conflicts?|Heads up:|Note:|Looking ahead|[A-Z][a-z]+ [a-z]+))/g,
    '\n\n'
  )

  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)

  const blocks: NoteBlock[] = []
  let currentBulletList: { type: 'bullet'; items: string[] } | null = null
  let currentCheckList: { type: 'check'; items: { checked: boolean; text: string }[] } | null = null

  for (const line of rawLines) {
    // Check if line is a checklist item: ☐, ☑, ✓, [ ], [x]
    const checkMatch = line.match(/^([☐☑✓]|\[[ xX]?\])\s*(.*)$/)
    if (checkMatch) {
      currentBulletList = null
      const isChecked = checkMatch[1] === '☑' || checkMatch[1] === '✓' || checkMatch[1].toLowerCase().includes('x')
      if (!currentCheckList) {
        currentCheckList = { type: 'check', items: [] }
        blocks.push(currentCheckList)
      }
      currentCheckList.items.push({ checked: isChecked, text: checkMatch[2] })
      continue
    }

    // Check if line is a bullet item: •, -, *, 1., etc.
    const bulletMatch = line.match(/^([•*\-]|\d+\.)\s+(.*)$/) || line.match(/^([•])\s*(.*)$/)
    if (bulletMatch) {
      currentCheckList = null
      if (!currentBulletList) {
        currentBulletList = { type: 'bullet', items: [] }
        blocks.push(currentBulletList)
      }
      currentBulletList.items.push(bulletMatch[2])
      continue
    }

    currentBulletList = null
    currentCheckList = null

    const isEmojiHeader = new RegExp(`^(?:${SECTION_EMOJIS.join('|')}|##|###|\\*\\*)`, 'u').test(line)
    const knownSection = !isEmojiHeader ? matchKnownSection(line) : null
    const isColonHeader = !isEmojiHeader && !knownSection && line.endsWith(':') && line.length < 55

    if (isEmojiHeader || knownSection || isColonHeader) {
      const cleanHeader =
        knownSection ||
        line
          .replace(/^#+\s*/, '')
          .replace(/^\*\*|\*\*$/g, '')
          .trim()

      const headerNormalized = cleanHeader.replace(/^[^\p{L}\p{N}]+/u, '').trim().toLowerCase()
      const isRedundantPlanHeader = /^(?:today'?s\s+plans?|todays\s+plans?)$/i.test(headerNormalized)
      const matchesTitle = title && title.toLowerCase().includes(headerNormalized)

      if (isRedundantPlanHeader || matchesTitle) {
        continue
      }

      blocks.push({ type: 'header', text: cleanHeader })
    } else {
      blocks.push({ type: 'paragraph', text: line })
    }
  }

  return blocks
}

function renderBoldParts(text: string): React.ReactNode {
  if (!text.includes('**')) return text
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>
    }
    return part
  })
}

function renderInlineFormatting(text: string, allowLeadLabel = false): React.ReactNode {
  if (allowLeadLabel && !text.includes('**')) {
    // Match leading label like "8:30–9:30 AM: ...", "Lolly: ...", "Everyone (Lolly, Granny, Katie): ...", "Heads up: ..."
    const colonMatch = text.match(/^([A-Z0-9][^:]{1,42}:)\s+(.+)$/)
    if (colonMatch) {
      return (
        <>
          <strong>{colonMatch[1]}</strong> {colonMatch[2]}
        </>
      )
    }
  }
  return renderBoldParts(text)
}

export function FormattedNote({ body, title }: { body: string; title?: string }) {
  const blocks = parseNoteBody(body, title)

  if (blocks.length === 0) {
    return <p className="note-body-plain">{body}</p>
  }

  return (
    <div className="note-body-formatted">
      {blocks.map((block, idx) => {
        if (block.type === 'header') {
          return (
            <h4 key={idx} className="note-section-heading">
              {renderInlineFormatting(block.text ?? '', false)}
            </h4>
          )
        }
        if (block.type === 'bullet') {
          return (
            <ul key={idx} className="note-bullet-list">
              {(block.items as string[]).map((item, itemIdx) => (
                <li key={itemIdx}>{renderInlineFormatting(item, true)}</li>
              ))}
            </ul>
          )
        }
        if (block.type === 'check') {
          return (
            <ul key={idx} className="note-check-list">
              {(block.items as { checked: boolean; text: string }[]).map((item, itemIdx) => (
                <li key={itemIdx} className={item.checked ? 'is-checked' : ''}>
                  <span className="note-check-icon" aria-hidden="true">
                    {item.checked ? '☑' : '☐'}
                  </span>
                  <span>{renderInlineFormatting(item.text, true)}</span>
                </li>
              ))}
            </ul>
          )
        }
        return (
          <p key={idx} className="note-paragraph">
            {renderInlineFormatting(block.text ?? '', true)}
          </p>
        )
      })}
    </div>
  )
}
