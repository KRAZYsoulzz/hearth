// Mirrors src/lib/dueChores.ts, src/dates.ts, and netlify/lib/weather.mjs for consistent Hearth summaries.

export interface ChoreRow {
  id: string;
  name: string;
  times_per_week: number;
  duration_minutes: number;
  sort_order: number;
  days_of_week: number[] | null;
}

export interface ChoreInstanceRow {
  id: string;
  chore_id: string;
  scheduled_date: string;
  status: string;
}

export interface EventRow {
  id: string;
  title: string;
  person_id: string | null;
  event_date: string | null;
  end_date: string | null;
  days_of_week: number[] | null;
  start_time: string | null;
  end_time: string | null;
  all_day: boolean;
  notes: string;
  exception_dates: string[] | null;
}

export interface WeatherResult {
  available: boolean;
  summary: string;
  alerts: Array<{ event: string; severity: string; headline: string }>;
  alertsChecked: boolean;
  tomorrow: { high: number; low: number; rainChance: number | null; condition: string; emoji: string } | null;
}

const WMO: Array<[number[], string, string]> = [
  [[0], 'Clear', '☀️'],
  [[1], 'Mostly clear', '🌤️'],
  [[2], 'Partly cloudy', '⛅'],
  [[3], 'Overcast', '☁️'],
  [[45, 48], 'Fog', '🌫️'],
  [[51, 53, 55], 'Drizzle', '🌦️'],
  [[56, 57], 'Freezing drizzle', '🌧️'],
  [[61, 63, 65], 'Rain', '🌧️'],
  [[66, 67], 'Freezing rain', '🌧️'],
  [[71, 73, 75, 77], 'Snow', '❄️'],
  [[80, 81, 82], 'Rain showers', '🌦️'],
  [[85, 86], 'Snow showers', '🌨️'],
  [[95], 'Thunderstorms', '⛈️'],
  [[96, 99], 'Thunderstorms with hail', '⛈️'],
];

function describeWmo(code: unknown): { condition: string; emoji: string } {
  const n = Number(code);
  for (const [codes, condition, emoji] of WMO) {
    if (codes.includes(n)) return { condition, emoji };
  }
  return { condition: 'Unsettled', emoji: '🌡️' };
}

export function localDateISO(timezone: string, offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(d);
}

export function weekdayIndex(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
}

export function addDaysISO(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 12, 0, 0));
  return dt.toISOString().slice(0, 10);
}

export function formatShortHeading(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return dt.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

function spreadDays(times: number, offset: number): number[] {
  const slots = 7;
  const count = Math.max(0, Math.min(times, slots));
  const used = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    let idx = count === 1 ? (offset + 2) % slots : Math.round((i * (slots - 1)) / (count - 1));
    if (count !== 1) idx = (idx + offset) % slots;
    let guard = 0;
    while (used.has(idx) && guard < slots) {
      idx = (idx + 1) % slots;
      guard += 1;
    }
    used.add(idx);
    out.push(idx);
  }
  return out.sort((a, b) => a - b);
}

function choreSlots(chore: ChoreRow, index: number): number[] {
  if (Array.isArray(chore.days_of_week) && chore.days_of_week.length > 0) {
    return [...new Set(chore.days_of_week)].sort((a, b) => a - b);
  }
  if (chore.times_per_week >= 7) return [0, 1, 2, 3, 4, 5, 6];
  return spreadDays(chore.times_per_week || 1, index);
}

export function dueChoresOnDate(
  chores: ChoreRow[],
  instances: ChoreInstanceRow[],
  isoDate: string
): Array<{ name: string; duration_minutes: number; status: string }> {
  const dow = weekdayIndex(isoDate);
  const byChore = new Map(chores.map((c) => [c.id, c]));
  const dateInstances = instances.filter((i) => i.scheduled_date === isoDate);
  const presentIds = new Set(dateInstances.map((i) => i.chore_id));

  const out: Array<{ name: string; duration_minutes: number; status: string }> = [];
  for (const inst of dateInstances) {
    if (inst.status === 'skipped') continue;
    const chore = byChore.get(inst.chore_id);
    if (!chore) continue;
    out.push({ name: chore.name, duration_minutes: chore.duration_minutes, status: inst.status });
  }
  chores.forEach((chore, idx) => {
    if (presentIds.has(chore.id)) return;
    if (choreSlots(chore, idx).includes(dow)) {
      out.push({ name: chore.name, duration_minutes: chore.duration_minutes, status: 'todo' });
    }
  });
  return out;
}

export function eventsOnDate(events: EventRow[], isoDate: string): EventRow[] {
  const dow = weekdayIndex(isoDate);
  return events
    .filter((ev) => {
      // Standing Hilltop rule: never show UBC events in summaries
      if (/\bUBC\b/i.test(ev.title || '')) return false;
      if (Array.isArray(ev.exception_dates) && ev.exception_dates.includes(isoDate)) return false;
      if (Array.isArray(ev.days_of_week) && ev.days_of_week.length > 0) {
        if (!ev.days_of_week.includes(dow)) return false;
        if (ev.event_date && isoDate < ev.event_date) return false;
        if (ev.end_date && isoDate > ev.end_date) return false;
        return true;
      }
      if (!ev.event_date) return false;
      if (ev.end_date) return isoDate >= ev.event_date && isoDate <= ev.end_date;
      return ev.event_date === isoDate;
    })
    .sort((a, b) => (a.start_time || '99:99').localeCompare(b.start_time || '99:99'));
}

export async function fetchWeather(
  latitude: number | null,
  longitude: number | null,
  timezone: string
): Promise<WeatherResult> {
  const empty: WeatherResult = { available: false, summary: '', alerts: [], alertsChecked: false, tomorrow: null };
  if (latitude == null || longitude == null || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return empty;
  }
  try {
    const forecastUrl =
      `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
      `&temperature_unit=fahrenheit&timezone=${encodeURIComponent(timezone)}&forecast_days=2`;
    const alertsUrl = `https://api.weather.gov/alerts/active?point=${latitude},${longitude}`;

    const [fRes, aRes] = await Promise.allSettled([
      fetch(forecastUrl, { signal: AbortSignal.timeout(6000) }).then((r) => (r.ok ? r.json() : null)),
      fetch(alertsUrl, {
        headers: { 'User-Agent': 'HearthFamilyApp/1.4 (gage.ewalt@gmail.com)', Accept: 'application/geo+json' },
        signal: AbortSignal.timeout(6000),
      }).then((r) => (r.ok ? r.json() : null)),
    ]);

    const daily = fRes.status === 'fulfilled' ? fRes.value?.daily : null;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) return empty;

    const parseDay = (i: number) => {
      const high = typeof daily.temperature_2m_max?.[i] === 'number' ? Math.round(daily.temperature_2m_max[i]) : null;
      const low = typeof daily.temperature_2m_min?.[i] === 'number' ? Math.round(daily.temperature_2m_min[i]) : null;
      if (high === null || low === null) return null;
      const rainRaw = daily.precipitation_probability_max?.[i];
      const rainChance = typeof rainRaw === 'number' ? Math.max(0, Math.min(100, Math.round(rainRaw))) : null;
      return { high, low, rainChance, ...describeWmo(daily.weather_code?.[i]) };
    };

    const today = parseDay(0);
    const tomorrow = parseDay(1);
    if (!today) return empty;

    let alertsChecked = false;
    const alerts: Array<{ event: string; severity: string; headline: string }> = [];
    if (aRes.status === 'fulfilled' && aRes.value && Array.isArray(aRes.value.features)) {
      alertsChecked = true;
      for (const f of aRes.value.features.slice(0, 5)) {
        const p = f?.properties;
        if (p?.event && (!p.status || p.status === 'Actual')) {
          alerts.push({ event: p.event, severity: p.severity || 'Unknown', headline: p.headline || '' });
        }
      }
    }

    const parts = [`${today.emoji} ${today.condition}`, `High ${today.high}°F / Low ${today.low}°F`];
    if (today.rainChance !== null) parts.push(`${today.rainChance}% chance of rain`);
    if (alertsChecked && alerts.length > 0) {
      parts.push(`⚠️ Weather alert: ${alerts.slice(0, 3).map((a) => a.event).join(', ')}`);
    }
    return { available: true, summary: parts.join(' · '), alerts, alertsChecked, tomorrow };
  } catch {
    return empty;
  }
}

export function formatClock(value: string | null): string {
  if (!value) return '';
  const [hRaw, mRaw] = value.slice(0, 5).split(':');
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (Number.isNaN(h) || Number.isNaN(m)) return '';
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 || 12;
  return `${hr}:${String(m).padStart(2, '0')} ${suffix}`;
}
