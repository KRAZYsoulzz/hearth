import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { chicagoDateISO, formatChicagoHeading } from './dates.ts'

/** Instant -> America/Chicago calendar date. Offsets differ across CST, CDT, and the 2026 DST edges. */
const BOUNDARIES: Array<[string, string, string]> = [
  ['2026-03-08T05:30:00.000Z', '2026-03-07', 'Saturday, Mar 7'],
  ['2026-03-08T06:30:00.000Z', '2026-03-08', 'Sunday, Mar 8'],
  ['2026-07-16T04:30:00.000Z', '2026-07-15', 'Wednesday, Jul 15'],
  ['2026-07-16T05:30:00.000Z', '2026-07-16', 'Thursday, Jul 16'],
  ['2026-11-01T04:30:00.000Z', '2026-10-31', 'Saturday, Oct 31'],
  ['2026-11-01T06:00:00.000Z', '2026-11-01', 'Sunday, Nov 1'],
  ['2026-11-02T05:30:00.000Z', '2026-11-01', 'Sunday, Nov 1'],
  ['2026-11-02T06:30:00.000Z', '2026-11-02', 'Monday, Nov 2'],
  ['2026-11-03T03:30:00.000Z', '2026-11-02', 'Monday, Nov 2'],
]

const ZONES = ['UTC', 'America/Chicago', 'Pacific/Honolulu', 'Asia/Tokyo']

describe('America/Chicago calendar dates', () => {
  it('keeps the same Chicago day and heading at DST and midnight boundaries', () => {
    for (const [instant, day, heading] of BOUNDARIES) {
      expect(chicagoDateISO(instant)).toBe(day)
      expect(formatChicagoHeading(instant)).toBe(heading)
    }
  })

  it('does not follow the device time zone', () => {
    const script = `
      import { chicagoDateISO, formatChicagoHeading } from './src/dates.ts'
      const cases = ${JSON.stringify(BOUNDARIES)}
      for (const [instant, day, heading] of cases) {
        const gotDay = chicagoDateISO(instant)
        const gotHeading = formatChicagoHeading(instant)
        if (gotDay !== day || gotHeading !== heading) {
          console.error(JSON.stringify({ tz: process.env.TZ, instant, day, heading, gotDay, gotHeading }))
          process.exit(1)
        }
      }
      console.log('ok')
    `
    for (const tz of ZONES) {
      const result = spawnSync(
        process.execPath,
        ['--experimental-strip-types', '--input-type=module', '-e', script],
        { cwd: new URL('..', import.meta.url), env: { ...process.env, TZ: tz }, encoding: 'utf8' },
      )
      expect(result.stdout, result.stderr).toContain('ok')
      expect(result.status).toBe(0)
    }
  })
})
