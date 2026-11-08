import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { dueReminders } from './schedule.ts'
import type { Reminder } from './types.ts'

function reminder(dueAt: string, done = false): Reminder {
  return {
    id: dueAt,
    body: 'Pack lunch',
    dueAt,
    personId: null,
    repeat: 'none',
    done,
    completedAt: null,
    createdAt: '2026-11-08T12:00:00.000Z',
  }
}

describe('dueReminders Chicago calendar day', () => {
  it('includes 8pm Chicago Nov 8 when today is Nov 8, including on a UTC device', () => {
    const today = '2026-11-08'
    const evening = '2026-11-09T02:00:00.000Z'
    const nextMidnight = '2026-11-09T06:00:00.000Z'
    const due = dueReminders([reminder(evening), reminder(nextMidnight), reminder(evening, true)], today)
    expect(due.map((item) => item.dueAt)).toEqual([evening])

    const script = `
      import { dueReminders } from './src/schedule.ts'
      const today = '2026-11-08'
      const evening = '2026-11-09T02:00:00.000Z'
      const nextMidnight = '2026-11-09T06:00:00.000Z'
      const row = (dueAt, done = false) => ({
        id: dueAt, body: 'Pack lunch', dueAt, personId: null, repeat: 'none', done, completedAt: null, createdAt: '2026-11-08T12:00:00.000Z',
      })
      const due = dueReminders([row(evening), row(nextMidnight), row(evening, true)], today)
      if (due.length !== 1 || due[0].dueAt !== evening) {
        console.error(JSON.stringify({ tz: process.env.TZ, due }))
        process.exit(1)
      }
      console.log('ok')
    `
    const result = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '-e', script],
      {
        cwd: fileURLToPath(new URL('..', import.meta.url)),
        env: { ...process.env, TZ: 'UTC' },
        encoding: 'utf8',
      },
    )
    expect(result.stdout, result.stderr).toContain('ok')
    expect(result.status).toBe(0)
  })
})
