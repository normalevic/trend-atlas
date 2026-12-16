import { editionDate } from '../format.ts'
import { Calendar, ChevronLeft, ChevronRight, Explore, OpenInNew } from './icons.tsx'

type Props = {
  days: string[] // newest first
  day?: string
  onDay: (day: string) => void
  chartex: string
  retentionDays: number
}

export function Header({ days, day, onDay, chartex, retentionDays }: Props) {
  const index = day ? days.indexOf(day) : -1
  const older = days[index + 1]
  const newer = index > 0 ? days[index - 1] : undefined
  return (
    <header className="header">
      <div className="wrap header-row">
        <a className="brand" href="#top">
          <span className="brand-mark" aria-hidden="true">
            <Explore size={18} />
          </span>
          <span className="brand-dot" aria-hidden="true" />
          <span className="brand-name">Trend Atlas</span>
        </a>
        <div className="header-tools">
          {day && (
            <div className="edition">
              <button className="edition-step" type="button" disabled={!older} onClick={() => older && onDay(older)} aria-label="Previous edition">
                <ChevronLeft />
              </button>
              <div className="edition-current">
                <Calendar />
                <span className="edition-label">
                  <span className="long">Edition: {editionDate(day)}</span>
                  <span className="short">{editionDate(day, false)}</span>
                </span>
                {/* How long the archive keeps editions; the picker below lists every one of them. */}
                {retentionDays > 0 && <span className="archive-badge" aria-hidden="true">{retentionDays}d</span>}
                <select className="edition-select" value={day} onChange={(e) => onDay(e.target.value)} aria-label="Edition">
                  {days.map((d) => (
                    <option key={d} value={d}>
                      {editionDate(d)}
                    </option>
                  ))}
                </select>
              </div>
              <button className="edition-step" type="button" disabled={!newer} onClick={() => newer && onDay(newer)} aria-label="Next edition">
                <ChevronRight />
              </button>
            </div>
          )}
          <a className="chartex" href={chartex} target="_blank" rel="noopener noreferrer">
            <span className="chartex-text">Chartex sounds</span>
            <span className="sr-only"> (opens in a new tab)</span>
            <OpenInNew />
          </a>
        </div>
      </div>
    </header>
  )
}
