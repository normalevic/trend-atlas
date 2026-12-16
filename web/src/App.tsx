import { useEffect, useMemo, useState } from 'react'
import { ALL, affectedCharts, mergeGroups, periodDays, topicGroups, type Group, type Payload, type Period, type Problem, type Sort } from './feed.ts'
import { editionDate, list } from './format.ts'
import { FilterBar } from './components/FilterBar.tsx'
import { Header } from './components/Header.tsx'
import { Notice } from './components/Notice.tsx'
import { VideoCard } from './components/VideoCard.tsx'

const chartex = 'https://chartex.com/tiktok/sounds/24-hours/united-states'
const whole = new Intl.NumberFormat('en-US')
const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 3 })
const month = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

// Closed notices are remembered in this browser. A notice for another day or other reasons is a new one.
const closedKey = 'trend-atlas.closed-notices'
function closedNotices(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(closedKey) ?? '[]')
    return Array.isArray(saved) ? saved.filter((key) => typeof key === 'string') : []
  } catch {
    return []
  }
}

// A link ending in #ai opens the AI topic, as on the previous page.
function linkedTopic(aiTopic: string) {
  return window.location.hash.startsWith('#ai') ? aiTopic : null
}

export function App({ payload }: { payload: Payload }) {
  const issues = payload.preview ? payload.demo : payload.live
  const apifySpend = payload.apifySpend
  const [day, setDay] = useState(issues[0]?.day ?? '')
  const [topic, setTopic] = useState(() => linkedTopic(payload.aiTopic) ?? ALL)
  const [period, setPeriod] = useState<Period>('week')
  const [sort, setSort] = useState<Sort>('velocity')
  const [playing, setPlaying] = useState<string | null>(null)
  const [closed, setClosed] = useState(closedNotices)

  useEffect(() => {
    const open = () => {
      const linked = linkedTopic(payload.aiTopic)
      if (linked) setTopic(linked)
    }
    window.addEventListener('hashchange', open)
    return () => window.removeEventListener('hashchange', open)
  }, [payload.aiTopic])

  const issue = issues.find((i) => i.day === day) ?? issues[0]
  const aiTopic = issue?.configured ? null : payload.aiTopic
  const localTopic = issue?.configured ? '' : payload.localTopic
  const groups = useMemo(() => (issue ? topicGroups(issue, period, sort, aiTopic) : []), [issue, period, sort, aiTopic])
  // A topic missing from another edition falls back to all topics.
  const group = groups.find((g) => g.topic === topic)
  const cards = useMemo(() => (group ? group.cards : mergeGroups(groups, sort)), [group, groups, sort])
  const summary = { group, count: cards.length, topics: groups.length, period, sort, aiTopic, localTopic, aiMinLikes: payload.aiMinLikes }
  const status = payload.preview ? null : payload.status
  const problems = issue && status?.day === issue.day ? (status.issues ?? []) : []
  // A run that failed before saving anything leaves a status newer than every edition.
  const failed = status?.issues?.length && (!issues[0] || status.day > issues[0].day) ? { day: status.day, problems: status.issues } : null

  // Switching what the grid shows stops the video that is playing in place.
  function stopping<T>(set: (value: T) => void) {
    return (value: T) => {
      setPlaying(null)
      set(value)
    }
  }
  const show = { day: stopping(setDay), topic: stopping(setTopic), period: stopping(setPeriod) }

  function close(key: string) {
    const next = [...closed.filter((k) => k !== key), key].slice(-20)
    setClosed(next)
    try {
      localStorage.setItem(closedKey, JSON.stringify(next))
    } catch {
      // Storage is off: the notice stays closed until the page reloads.
    }
  }
  const notices = {
    demo: 'demo',
    failed: failed ? 'failed ' + failed.day + ' ' + reasons(failed.problems) : '',
    partial: issue && problems.length ? 'partial ' + issue.day + ' ' + reasons(problems) : '',
  }
  const open = (key: string) => key !== '' && !closed.includes(key)

  return (
    <>
      <Header days={issues.map((i) => i.day)} day={issue?.day} onDay={show.day} chartex={chartex} retentionDays={payload.retentionDays ?? 0} />
      {apifySpend && (
        <p className="wrap apify-spend">
          <span>{payload.preview ? 'Example Apify spend' : 'Estimated Apify spend'} · {month.format(new Date(apifySpend.month + '-01T00:00:00Z'))}</span>
          <strong>{dollars.format(apifySpend.usd)}</strong>
        </p>
      )}
      {payload.preview && open(notices.demo) && (
        <Notice tone="info" onClose={() => close(notices.demo)}>
          <strong>Demo mode:</strong> made-up videos and numbers.
        </Notice>
      )}
      {failed && open(notices.failed) && (
        <Notice tone="warning" onClose={() => close(notices.failed)}>
          <strong>No edition for {editionDate(failed.day)}:</strong> {reasons(failed.problems)}.
          {issues.length > 0 && ' Showing earlier editions.'}
        </Notice>
      )}
      {problems.length > 0 && open(notices.partial) && (
        <Notice tone="warning" onClose={() => close(notices.partial)}>
          <strong>Partial collection:</strong> {reasons(problems)}. {shortened(affectedCharts(problems))} may have fewer videos in this edition.
        </Notice>
      )}
      {issue ? (
        <>
          <FilterBar
            topics={groups.map((g) => g.topic)}
            topic={group?.topic ?? ALL}
            onTopic={show.topic}
            localTopic={localTopic}
            period={period}
            onPeriod={show.period}
            sort={sort}
            onSort={setSort}
            summary={<Summary {...summary} place="bar" />}
          />
          <main className="wrap page">
            <h1 className="sr-only">
              Trend Atlas: {group ? group.topic : 'all topics'}, edition of {editionDate(issue.day)}
            </h1>
            {/* On phones the summary scrolls with the page, so the sticky bar keeps only chips and toggles. */}
            <Summary {...summary} place="page" />
            {cards.length ? (
              <ul className="grid">
                {cards.map((card) => (
                  <li key={card.id}>
                    <VideoCard
                      card={card}
                      sort={sort}
                      local={card.topic === localTopic}
                      resolver={Boolean(payload.resolver)}
                      playing={playing === card.id}
                      onPlay={() => setPlaying(card.id)}
                      onStop={() => setPlaying(null)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyChart group={group} period={period} onPeriod={show.period} />
            )}
          </main>
          <footer className="wrap footer">
            <span>
              {payload.preview ? 'Demo' : issue.provider} · {editionDate(issue.day)}
            </span>
          </footer>
        </>
      ) : (
        <main className="wrap page">
          <h1 className="sr-only">Trend Atlas</h1>
          <div className="empty">
            <h2>No editions yet</h2>
            <p>The first edition appears after a collection run.</p>
            {!payload.publicFeed && <code>./watch collect</code>}
          </div>
        </main>
      )}
    </>
  )
}

function reasons(problems: Problem[]) {
  return [...new Set(problems.map((p) => p.message))].join(', ')
}

function shortened(charts: string[]) {
  if (!charts.length) return 'Some charts'
  return charts.length > 3 ? charts.length + ' charts' : list(charts)
}

type SummaryProps = { group?: Group; count: number; topics: number; period: Period; sort: Sort; aiTopic: string | null; localTopic: string; aiMinLikes: number }

// Rendered twice: in the sticky bar on wider screens and in the page on phones; CSS shows one of them.
function Summary({ group, count, topics, period, sort, aiTopic, localTopic, aiMinLikes, place }: SummaryProps & { place: 'bar' | 'page' }) {
  const videos = count === 1 ? '1 video' : count + ' videos'
  const when = 'published in the last ' + periodDays[period] + ' days'
  const order = sort === 'velocity' ? 'Fastest like growth first: likes gained over the last day, or likes per day since publication until a video is measured twice.' : 'Most liked first.'
  let scope = videos + ' from ' + topics + ' topics, ' + when + '.'
  if (group?.topic === aiTopic)
    scope = videos + ' ' + when + ', any topic, from ' + whole.format(aiMinLikes) + ' likes, with AI use stated in the caption or hashtags.'
  else if (group?.topic === localTopic) scope = videos + ' ' + when + '. No minimum for likes, views or growth.'
  else if (group) scope = videos + ' ' + when + '.'
  return (
    <div className={'summary in-' + place}>
      <p>
        {scope} {count > 1 && order}
      </p>
      {group && group.queries.length > 0 && <p className="queries">Search queries: {group.queries.join(', ')}</p>}
    </div>
  )
}

function EmptyChart({ group, period, onPeriod }: { group?: Group; period: Period; onPeriod: (p: Period) => void }) {
  const other: Period = period === 'week' ? 'month' : 'week'
  const name = period === 'week' ? 'weekly' : 'monthly'
  return (
    <div className="empty">
      {group?.missing ? (
        <>
          <h2>
            No {name} chart for {group.topic} in this edition
          </h2>
          {period === 'month' && <p>The monthly search runs once a week.</p>}
        </>
      ) : (
        <h2>No videos passed the filters for the last {period}</h2>
      )}
      <button className="button" type="button" onClick={() => onPeriod(other)}>
        Show last {other}
      </button>
    </div>
  )
}
