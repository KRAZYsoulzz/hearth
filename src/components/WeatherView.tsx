import type { WeatherResult } from '../lib/weatherParse.ts'

export function alertTone(severity: string): { background: string; color: string } {
  return severity === 'Severe' || severity === 'Extreme'
    ? { background: '#fde2df', color: '#9b2c22' }
    : { background: '#fff0c9', color: '#8a5a00' }
}

/** Presentational card. Renders nothing when there is nothing to show. */
export function WeatherView({ weather }: { weather: WeatherResult | null }) {
  if (!weather || (!weather.available && weather.alerts.length === 0)) return null
  return (
    <section aria-label="Today's weather">
      <div className="card weather-card">
        {weather.available && (
          <div className="weather-row">
            <span className="weather-icon-badge" aria-hidden="true">{weather.emoji ?? '🌡️'}</span>
            <div className="weather-copy">
              {weather.location && <span className="kicker weather-loc">{weather.location}</span>}
              <strong className="weather-cond">{weather.condition}</strong>
              <div className="weather-metrics">
                <span className="weather-temp-pill">
                  {`High ${weather.high}° · Low ${weather.low}°`}
                </span>
                {weather.rainChance !== null && (
                  <span className="weather-rain-pill">
                    {`💧 Rain ${weather.rainChance}%`}
                  </span>
                )}
              </div>
            </div>
          </div>
        )}
        {weather.alerts.length > 0 && (
          <ul className="weather-alerts">
            {weather.alerts.map((alert) => (
              <li
                key={alert.event}
                title={alert.headline || alert.event}
                className="weather-alert-pill"
                style={alertTone(alert.severity)}
              >
                ⚠️ {alert.event}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
