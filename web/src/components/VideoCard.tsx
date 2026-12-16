import { useState } from 'react'
import type { Card, Sort } from '../feed.ts'
import { age, caption, compact, handle } from '../format.ts'
import { Bookmark, ChatBubble, OpenInNew, PlayArrow, Share, Visibility } from './icons.tsx'

type Props = {
  card: Card
  sort: Sort
  local: boolean
  resolver: boolean
  playing: boolean
  onPlay: () => void
  onStop: () => void
}

export function VideoCard({ card, sort, local, resolver, playing, onPlay, onStop }: Props) {
  // Try the file link saved at collection time first, then ask the local server (`./watch serve`)
  // for a fresh one. A page opened as a file has no server, so only the saved link is tried there.
  const sources = [card.play, resolver ? '/play/' + card.id + '?u=' + encodeURIComponent(card.url) : undefined]
    .filter((s): s is string => Boolean(s))
  const [attempt, setAttempt] = useState(0)
  const text = caption(card.title)
  const author = handle(card.url)
  const perDay = card.likesPerDay == null ? '' : '+' + compact(card.likesPerDay) + ' / day'
  const likes = card.likes == null ? '' : compact(card.likes) + ' likes'
  const [metric, detail] = sort === 'velocity' && perDay ? [perDay, likes] : [likes, perDay]
  // Comments, shares and saves show up once the collector keeps them; today it stores views and likes.
  const stats = [
    { Icon: Visibility, value: card.views, label: 'views' },
    { Icon: ChatBubble, value: card.comments, label: 'comments' },
    { Icon: Share, value: card.shares, label: 'shares' },
    { Icon: Bookmark, value: card.saves, label: 'saves' },
  ].filter((s) => s.value != null)
  const canPlay = attempt < sources.length

  return (
    <article className="card">
      <div className="media">
        {playing && canPlay ? (
          <video key={sources[attempt]} className="player" src={sources[attempt]} poster={card.cover} controls autoPlay playsInline onEnded={onStop} onError={() => setAttempt(attempt + 1)} />
        ) : (
          <Cover card={card} />
        )}
        {playing && !canPlay && (
          <div className="unavailable" role="status">
            <p>Preview unavailable. Open the video on TikTok.</p>
            <a href={card.url} target="_blank" rel="noopener noreferrer">
              Open on TikTok
            </a>
            <button type="button" onClick={onStop}>
              Show cover
            </button>
          </div>
        )}
        {!playing && (
          <>
            <div className="scrim" />
            <span className={'badge' + (local ? ' local' : '')}>{card.topic}</span>
            {sources.length > 0 && (
              <button className="play" type="button" onClick={() => { setAttempt(0); onPlay() }} aria-label={'Play video: ' + (text || author || card.topic)}>
                <PlayArrow size={26} />
              </button>
            )}
            <div className="overlay">
              <div className="who">
                <div className="who-line">
                  {author && <span className="author">{author}</span>}
                  <span className="age">{age(card.published, card.at)}</span>
                </div>
                {text && <p className="caption">{text}</p>}
              </div>
              {stats.length > 0 && (
                <ul className="stats">
                  {stats.map(({ Icon, value, label }) => (
                    <li key={label}>
                      <Icon size={18} />
                      <span>{compact(value)}</span>
                      <span className="sr-only"> {label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
        {card.url && (
          <a className="open" href={card.url} target="_blank" rel="noopener noreferrer" aria-label="Open on TikTok (new tab)">
            <OpenInNew />
          </a>
        )}
      </div>
      <div className="foot">
        <span className="metric">{metric}</span>
        {detail && <span className="metric-detail">{detail}</span>}
      </div>
    </article>
  )
}

// Cover image; when the signed TikTok link has expired, a frame of the video file; then an empty frame.
function Cover({ card }: { card: Card }) {
  const [source, setSource] = useState<'cover' | 'frame' | 'none'>(card.cover ? 'cover' : card.play ? 'frame' : 'none')
  if (source === 'cover')
    return <img src={card.cover} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setSource(card.play ? 'frame' : 'none')} />
  if (source === 'frame')
    return <video className="frame" src={card.play + '#t=0.5'} muted playsInline preload="metadata" aria-hidden="true" onError={() => setSource('none')} />
  return <div className="placeholder" />
}
