import { WEEKDAY_INITIALS, WEEKDAY_NAMES, formatWeekLabel, weekdayIndex } from '../dates.ts'

export type DayMark = { count: number; done: boolean }

export function WeekBar({ start, selected, today, marks, onSelect, onShift, onToday }: { start: string; selected: string; today: string; marks: Record<string, DayMark | undefined>; onSelect: (iso: string) => void; onShift: (dir: -1 | 1) => void; onToday: () => void }) {
  const days = Array.from({ length: 8 }, (_, index) => add(start, index))
  return (
    <div className="week">
      <div className="weekbar">
        <button className="icon-btn" type="button" aria-label="Previous week" onClick={() => onShift(-1)}>‹</button>
        <div>
          <strong>{formatWeekLabel(start)}</strong>
          <button className="text-btn" type="button" onClick={onToday}>Today</button>
        </div>
        <button className="icon-btn" type="button" aria-label="Next week" onClick={() => onShift(1)}>›</button>
      </div>
      <div className="days" role="tablist" aria-label="Days">
        {days.map((iso) => {
          const mark = marks[iso]
          const day = weekdayIndex(iso)
          return (
            <button key={iso} type="button" className={`day ${iso === today ? 'is-today' : ''}`} aria-pressed={iso === selected} onClick={() => onSelect(iso)}>
              <span>{WEEKDAY_INITIALS[day]}</span>
              <strong>{Number(iso.slice(-2))}</strong>
              {mark && mark.count > 0 && <i className={mark.done ? 'done' : ''} />}
              <span className="sr-only">{WEEKDAY_NAMES[day]}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function add(start: string, days: number): string {
  const [y, m, d] = start.split('-').map(Number)
  const date = new Date(y, m - 1, d + days, 12)
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}
