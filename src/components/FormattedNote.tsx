import React from 'react'

export type DoneNoteItem = { done: true; text: string }

export interface NoteBlock {
  type: 'header' | 'bullet' | 'check' | 'paragraph'
  text?: string
  items?: (string | DoneNoteItem | { checked: boolean; text: string })[]
}

// Private-use marker that replaces a legacy "(done ✓)" / "(done ☑️)" suffix before any line splitting.
// Bots wrote that suffix for completed chores; splitting on the checkmark inside the parentheses used to
// push "☑ )" onto its own line.
const DONE_MARK = '\uE000'
const DONE_SUFFIX = /\s*[(\[]\s*(?:(?:done|completed?|finished)\s*[☑✓✔✅]?\uFE0F?|[☑✓✔✅]\uFE0F?\s*(?:done|completed?)?)\s*[)\]]/giu
const HEADER_WORDS = "(?:Today|Schedule|Plans?|Chores|Dinner|Meals?|Looking|Reminders?|Heads|Conflicts?|Overlaps?|Tomorrow)"

/** How many unclosed "(" or "[" precede this offset. Used so we never split a line inside parentheses. */
function parenDepth(text: string, offset: number): number {
  let depth = 0
  for (let i = 0; i < offset; i++) {
    const ch = text[i]
    if (ch === '(' || ch === '[') depth++
    else if ((ch === ')' || ch === ']') && depth > 0) depth--
  }
  return depth
}

/** Like String.replace, but leaves matches that sit inside parentheses/brackets untouched. */
function replaceOutsideParens(text: string, regex: RegExp, replacement: string): string {
  return text.replace(regex, (match: string, ...args: unknown[]) => {
    const offset = args.find((a) => typeof a === 'number') as number
    if (parenDepth(text, offset) > 0) return match
    const groups = args.filter((a) => typeof a === 'string') as string[]
    return replacement.replace(/\$(\d)/g, (_m, n: string) => groups[Number(n) - 1] ?? '')
  })
}

const STRUCK_ITEM = /^~~\s*(.+?)\s*~~$/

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

  // Legacy done marker: "(done ✓)", "(done ☑️)", "(✓)" ... becomes a marker so it can never be split.
  text = text.replace(DONE_SUFFIX, DONE_MARK)

  // Ensure newlines before section emoji headers when they are glued after a sentence, or lead a known
  // section title. An emoji in the middle of a bullet ("Cat Litter ⏰ 5 PM") must NOT start a new line.
  for (const emoji of SECTION_EMOJIS) {
    const after = new RegExp(`(?<=[.!?)\\]])\\s*(${emoji})`, 'gu')
    const before = new RegExp(`(?<=\\S)\\s+(${emoji})(?=\\s*(?:\\*\\*)?${HEADER_WORDS}\\b)`, 'gu')
    text = replaceOutsideParens(text, after, '\n\n$1')
    text = replaceOutsideParens(text, before, '\n\n$1')
  }

  // Ensure newlines before plain-text section headers if glued after punctuation
  text = text.replace(
    /(?<=[.!?])\s+(?=(?:Schedule|Today'?s Plans?|Chores|Dinner(?:\s+Tonight)?|Looking ahead to tomorrow|Heads[- ]?Up(?:\s+for\s+Tomorrow)?)\b)/gi,
    '\n\n'
  )

  // Ensure newlines before bullet items (•, a lone *) or checkboxes (☐ ☑ ✓ [ ]), but never inside parentheses.
  text = replaceOutsideParens(text, /(?<=\S)\s*(•|(?<=\s)\*(?=\s))/gu, '\n$1')
  // (a checkbox right after a bullet marker, as in "• ✓ ~~Name~~", belongs to that bullet)
  text = replaceOutsideParens(text, /(?<=[^\s•*-])\s*([☐☑✓]\uFE0F?|\[\s?\])/gu, '\n$1')

  // If a closing parenthesis is followed by concluding sentences like "No conflicts today."
  text = text.replace(
    /(?<=[)\uE000])\s+(?=(?:No conflicts|No overlaps|Conflicts?|Heads up:|Note:|Looking ahead|[A-Z][a-z]+ [a-z]+))/g,
    '\n\n'
  )

  const rawLines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    // drop orphan fragments left by a split emoji (a lone variation selector, stray ")" or "]")
    .filter((l) => l && !/^[\uFE0F\s)\]]+$/u.test(l))

  const blocks: NoteBlock[] = []
  let currentBulletList: { type: 'bullet'; items: (string | DoneNoteItem)[] } | null = null
  let currentCheckList: { type: 'check'; items: { checked: boolean; text: string }[] } | null = null

  const addDone = (doneText: string) => {
    currentCheckList = null
    if (!currentBulletList) {
      currentBulletList = { type: 'bullet', items: [] }
      blocks.push(currentBulletList)
    }
    currentBulletList.items.push({ done: true, text: doneText })
  }

  for (const rawLine of rawLines) {
    // Completed chores: legacy "Name (done ✓)" or the new "✓ ~~Name~~" / "- ~~Name~~" are one-line "done" items.
    const line = rawLine
    if (line.includes(DONE_MARK)) {
      const bare = line.split(DONE_MARK).join('').replace(/^([•*\-]|\d+\.)\s+/, '').replace(/\s+/g, ' ').trim()
      if (bare) {
        addDone(bare.replace(STRUCK_ITEM, '$1'))
      }
      continue
    }
    const struck = line.replace(/^(?:[•*\-]\s+)?(?:[✓✔]\uFE0F?\s*)?/u, '')
    const startsDone = /^(?:[•*\-]\s+)?[✓✔]\uFE0F?\s*~~/u.test(line)
    if (STRUCK_ITEM.test(struck) && (startsDone || /^[•*\-]\s+~~/.test(line) || /^~~/.test(line))) {
      addDone(struck.replace(STRUCK_ITEM, '$1'))
      continue
    }

    // Check if line is a checklist item: ☐, ☑, ✓, [ ], [x]
    const checkMatch = line.match(/^([☐☑✓]\uFE0F?|\[[ xX]?\])\s*(.*)$/u)
    if (checkMatch) {
      currentBulletList = null
      const mark = checkMatch[1].replace('\uFE0F', '')
      const isChecked = mark === '☑' || mark === '✓' || mark.toLowerCase().includes('x')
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

    const isStandaloneBoldHeader = /^\*\*[^*]+\*\*$/.test(line)
    const isEmojiHeader =
      isStandaloneBoldHeader || new RegExp(`^(?:${SECTION_EMOJIS.join('|')}|##|###)`, 'u').test(line)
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
  if (!text.includes('**') && !text.includes('~~')) return text
  const parts = text.split(/(\*\*[^*]+\*\*|~~[^~]+~~)/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i}>{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('~~') && part.endsWith('~~') && part.length > 4) {
      return <s key={i} className="note-struck">{part.slice(2, -2)}</s>
    }
    return part
  })
}

function renderInlineFormatting(text: string, allowLeadLabel = false): React.ReactNode {
  if (allowLeadLabel && !text.includes('**') && !text.includes('~~')) {
    // Match leading label like "8:30–9:30 AM: ...", "Lolly: ...", "Everyone (Lolly, Granny, Katie): ...", "Heads up: ..."
    const colonMatch = text.match(/^([A-Z0-9][^:]{1,42}:)\s+(.+)$/)
    if (colonMatch) {
      return (
        <>
          <strong>{colonMatch[1]}</strong> {renderBoldParts(colonMatch[2])}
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
              {(block.items as (string | DoneNoteItem)[]).map((item, itemIdx) =>
                typeof item === 'string' ? (
                  <li key={itemIdx}>{renderInlineFormatting(item, true)}</li>
                ) : (
                  <li key={itemIdx} className="is-done">
                    <s className="note-struck">{renderInlineFormatting(item.text, false)}</s>
                  </li>
                ),
              )}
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
