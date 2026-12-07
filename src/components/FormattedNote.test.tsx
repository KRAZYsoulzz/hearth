import { describe, expect, it } from 'vitest'
import { renderToString } from 'react-dom/server'
import { FormattedNote, parseNoteBody } from './FormattedNote'

export const TODAY_NOTE = [
  "📅 Today's Plans",
  '- Alexa: Work, 6:00 AM – 8:00 PM',
  '- Lilah: School, 8:00 AM – 3:35 PM',
  '- Lilah: Bedtime around 7:30 PM',
  '',
  "Alexa's at work until 8, so Gage has school pickup, dinner, and bedtime tonight.",
  '',
  '🍽️ Dinner Tonight',
  '- Chicken & Rice Bowls at 6:00 PM',
  '',
  '🧹 Chores',
  '- Sweep/Vacuum (done ✓)',
  '- Clean Kitchen & Living Room (done ✓)',
  '- Cat Litter',
  '',
  'No conflicts today.',
].join('\n')

type Item = string | { done: true; text: string } | { checked: boolean; text: string }
const chores = (body: string) => parseNoteBody(body).find((b) => b.type === 'bullet' && b.items?.some((i) => typeof i !== 'string' || i === 'Cat Litter'))

describe('done chores render on one line', () => {
  it.each(['✓', '☑', '☑️', '✔️', '✅'])('legacy "(done %s)" becomes a single done item', (mark) => {
    const body = `🧹 Chores\n- Sweep/Vacuum (done ${mark})\n- Clean Kitchen & Living Room (done ${mark})\n- Cat Litter`
    const blocks = parseNoteBody(body)
    expect(blocks.map((b) => b.type)).toEqual(['header', 'bullet'])
    expect(blocks[1].items).toEqual([
      { done: true, text: 'Sweep/Vacuum' },
      { done: true, text: 'Clean Kitchen & Living Room' },
      'Cat Litter',
    ])
  })

  it('handles the exact Today note: no stray ")" / checkbox lines', () => {
    const blocks = parseNoteBody(TODAY_NOTE, '☀️ Tuesday, Oct 27')
    expect(blocks.some((b) => b.type === 'check')).toBe(false)
    expect(chores(TODAY_NOTE)?.items).toEqual([
      { done: true, text: 'Sweep/Vacuum' },
      { done: true, text: 'Clean Kitchen & Living Room' },
      'Cat Litter',
    ])
    expect(blocks.filter((b) => b.type === 'header').map((b) => b.text)).toEqual(['🍽️ Dinner Tonight', '🧹 Chores'])
    const flat = JSON.stringify(blocks)
    expect(flat).not.toContain('")"')
    expect(flat).not.toContain('\\ufe0f"')
  })

  it('handles the glued single-line form bots sometimes send', () => {
    const body = '🧹 Chores • Sweep/Vacuum (done ☑️) • Clean Kitchen (done ☑️) • Cat Litter (done ☑️) No conflicts today.'
    const blocks = parseNoteBody(body)
    const list = blocks.find((b) => b.type === 'bullet')
    expect(list?.items).toEqual([{ done: true, text: 'Sweep/Vacuum' }, { done: true, text: 'Clean Kitchen' }, { done: true, text: 'Cat Litter' }])
    expect(blocks[blocks.length - 1]).toEqual({ type: 'paragraph', text: 'No conflicts today.' })
  })

  it.each([
    ['✓ ~~Sweep/Vacuum~~'],
    ['- ✓ ~~Sweep/Vacuum~~'],
    ['• ✓ ~~Sweep/Vacuum~~'],
    ['- ~~Sweep/Vacuum~~'],
    ['~~Sweep/Vacuum~~'],
  ])('new format %s is a done item in the same list as open chores', (line) => {
    const blocks = parseNoteBody(`🧹 Chores\n${line}\n- Cat Litter`)
    expect(blocks.map((b) => b.type)).toEqual(['header', 'bullet'])
    expect(blocks[1].items).toEqual([{ done: true, text: 'Sweep/Vacuum' }, 'Cat Litter'])
  })

  it('real checklists still work, and a variation selector is not left in the text', () => {
    const blocks = parseNoteBody('☐ Take out trash\n☑️ Feed cat\n[x] Dishes')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].type).toBe('check')
    expect(blocks[0].items as Item[]).toEqual([
      { checked: false, text: 'Take out trash' },
      { checked: true, text: 'Feed cat' },
      { checked: true, text: 'Dishes' },
    ])
  })
})

describe('emoji inside bullet text', () => {
  it.each(['🍽️', '🧹', '⏰', '☀️', '⚠️'])('%s mid-line does not split the bullet', (emoji) => {
    const body = `- Pickup ${emoji} at 3:30 PM\n- Soccer practice ${emoji}`
    const blocks = parseNoteBody(body)
    expect(blocks).toHaveLength(1)
    expect(blocks[0].items).toEqual([`Pickup ${emoji} at 3:30 PM`, `Soccer practice ${emoji}`])
  })

  it('does not split on an emoji inside parentheses', () => {
    const blocks = parseNoteBody('- Dentist (bring card ⚠️) at 4')
    expect(blocks).toHaveLength(1)
    expect(blocks[0].items).toEqual(['Dentist (bring card ⚠️) at 4'])
  })

  it('still splits a section emoji glued after a sentence', () => {
    const blocks = parseNoteBody('Busy day. 🍽️ Dinner Tonight - Tacos at 6')
    expect(blocks.map((b) => b.type)).toEqual(['paragraph', 'header'])
  })
})

describe('FormattedNote markup', () => {
  const html = renderToString(<FormattedNote body={TODAY_NOTE} title="☀️ Tuesday, Oct 27" />)

  it('renders done chores as struck-through list items with their text intact', () => {
    expect(html).toContain('class="is-done"')
    expect(html).toContain('<s class="note-struck">Sweep/Vacuum</s>')
    expect(html).toContain('<s class="note-struck">Clean Kitchen &amp; Living Room</s>')
    expect(html).not.toContain('note-check-icon')
    expect(html).not.toContain('(done')
  })

  it('renders ~~inline strike~~ inside bullets', () => {
    const out = renderToString(<FormattedNote body={'- Milk ~~eggs~~ bread'} />)
    expect(out).toContain('<s class="note-struck">eggs</s>')
  })

  it('keeps paragraphs with bold lead-in labels like **Dinner:** as paragraphs without stray asterisks', () => {
    const out = renderToString(
      <FormattedNote body={'**Dinner:** Garlic Butter Chicken & Broccoli Sheet Pan. Reheat to 165°F.'} />,
    )
    expect(out).toContain('<p class="note-paragraph"><strong>Dinner:</strong> Garlic Butter Chicken &amp; Broccoli Sheet Pan. Reheat to 165°F.</p>')
    expect(out).not.toContain('**')
  })
})
