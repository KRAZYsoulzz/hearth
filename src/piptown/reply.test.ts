import { describe, it, expect } from 'vitest'
import { formatReplyBody, resolveReplyAddressee } from './reply.ts'
import { HILLTOP_HEARTH_ID } from './timeAndGate.ts'

describe('Pip Town reply pure helpers', () => {
  describe('formatReplyBody', () => {
    it('formats a reply for a bot without an ask', () => {
      expect(formatReplyBody('Chef Pip', 'Making soup tonight')).toBe(
        '@Chef Pip (Pip Town reply): Making soup tonight'
      )
    })

    it('formats a reply for a bot with null or empty ask', () => {
      expect(formatReplyBody('Code Pip', 'Build passing', null)).toBe(
        '@Code Pip (Pip Town reply): Build passing'
      )
      expect(formatReplyBody('Code Pip', 'Build passing', '   ')).toBe(
        '@Code Pip (Pip Town reply): Build passing'
      )
    })

    it('formats a reply for a bot with an active ask', () => {
      const formatted = formatReplyBody(
        'Chef Pip',
        "Let's do roasted chicken",
        'What should we have for dinner?'
      )
      expect(formatted).toBe(
        "@Chef Pip (Pip Town reply): Let's do roasted chicken\n— re: What should we have for dinner?"
      )
    })

    it('trims whitespace on reply text and ask', () => {
      const formatted = formatReplyBody(
        'Penny',
        '   Looking into the budget   ',
        '  Need receipt from Home Depot  '
      )
      expect(formatted).toBe(
        '@Penny (Pip Town reply): Looking into the budget\n— re: Need receipt from Home Depot'
      )
    })
  })

  describe('resolveReplyAddressee', () => {
    it('returns "pip" for the Hilltop household ID constant', () => {
      expect(resolveReplyAddressee(HILLTOP_HEARTH_ID)).toBe('pip')
    })

    it('returns "pip" for Hilltop ID regardless of case or whitespace', () => {
      expect(resolveReplyAddressee('  f81ab9b2-0de0-4451-afc1-ce767859de41  ')).toBe('pip')
      expect(resolveReplyAddressee('F81AB9B2-0DE0-4451-AFC1-CE767859DE41')).toBe('pip')
    })

    it('returns "house_pip" for any other household', () => {
      expect(resolveReplyAddressee('b26c69c0-5a09-4a6b-b0aa-df640201524a')).toBe('house_pip')
      expect(resolveReplyAddressee('custom-household-123')).toBe('house_pip')
    })

    it('returns "house_pip" for null, undefined, or empty householdId', () => {
      expect(resolveReplyAddressee(null)).toBe('house_pip')
      expect(resolveReplyAddressee(undefined)).toBe('house_pip')
      expect(resolveReplyAddressee('')).toBe('house_pip')
    })
  })
})
