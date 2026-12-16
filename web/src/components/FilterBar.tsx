import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ALL, type Period, type Sort } from '../feed.ts'

type Props = {
  topics: string[]
  topic: string
  onTopic: (topic: string) => void
  localTopic: string
  period: Period
  onPeriod: (period: Period) => void
  sort: Sort
  onSort: (sort: Sort) => void
  summary: ReactNode
}

// Sticky under the header: the topic chips on one row, then the summary with period and sort on its right.
export function FilterBar({ topics, topic, onTopic, localTopic, period, onPeriod, sort, onSort, summary }: Props) {
  return (
    <section className="filters" aria-label="Filters">
      <div className="wrap filters-row">
        <TopicChips topics={topics} topic={topic} onTopic={onTopic} localTopic={localTopic} />
      </div>
      <div className="wrap summary-row">
        {summary}
        <div className="toggles">
          <Segmented
            label="Period"
            value={period}
            onChange={onPeriod}
            options={[
              ['week', 'Last week', '7 days'],
              ['month', 'Last month', '30 days'],
            ]}
          />
          <Segmented
            label="Sort"
            className="sort"
            value={sort}
            onChange={onSort}
            options={[
              ['velocity', 'Growth (likes/day)', 'Likes/day'],
              ['likes', 'Total likes', 'Total likes'],
            ]}
          />
        </div>
      </div>
    </section>
  )
}

type ChipProps = Pick<Props, 'topics' | 'topic' | 'onTopic' | 'localTopic'>

// One row that scrolls sideways when the topics do not fit; an edge fades only where chips are hidden.
function TopicChips({ topics, topic, onTopic, localTopic }: ChipProps) {
  const row = useRef<HTMLDivElement>(null)
  const [fade, setFade] = useState({ start: false, end: false })
  const names = [ALL, ...topics]

  useEffect(() => {
    const el = row.current
    if (!el) return
    const update = () => {
      const hidden = el.scrollWidth - el.clientWidth
      const start = el.scrollLeft > 1
      const end = el.scrollLeft < hidden - 1
      setFade((was) => (was.start === start && was.end === end ? was : { start, end }))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    el.addEventListener('scroll', update, { passive: true })
    return () => {
      observer.disconnect()
      el.removeEventListener('scroll', update)
    }
  }, [names.join('\n')])

  // Keep the selected chip in view, for example AI videos opened from a #ai link on a phone.
  useEffect(() => {
    const el = row.current
    const chip = el?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!el || !chip) return
    const box = el.getBoundingClientRect()
    const own = chip.getBoundingClientRect()
    const room = 40 // clear of the 32px fade
    if (own.left < box.left + room) el.scrollLeft -= box.left + room - own.left
    else if (own.right > box.right - room) el.scrollLeft += own.right - box.right + room
  }, [topic])

  return (
    <div ref={row} className={'pills' + (fade.start ? ' fade-start' : '') + (fade.end ? ' fade-end' : '')} role="group" aria-label="Topic">
      {names.map((name) => (
        <button key={name} type="button" className="pill" aria-pressed={name === topic} onClick={() => onTopic(name)}>
          {name === ALL ? 'All topics' : name}
          {/* The local topic is collected without like, view or growth floors. */}
          {name === localTopic && <span className="pill-tag">No min</span>}
        </button>
      ))}
    </div>
  )
}

type SegmentedProps<T extends string> = {
  label: string
  value: T
  options: [value: T, text: string, phoneText: string][] // phones fit both toggles on one row with the short text
  onChange: (value: T) => void
  className?: string
}

function Segmented<T extends string>({ label, value, options, onChange, className }: SegmentedProps<T>) {
  return (
    <div className={'segmented' + (className ? ' ' + className : '')} role="group" aria-label={label}>
      {options.map(([key, text, phoneText]) => (
        <button key={key} type="button" aria-pressed={key === value} onClick={() => onChange(key)}>
          <span className="long">{text}</span>
          <span className="short">{phoneText}</span>
        </button>
      ))}
    </div>
  )
}
