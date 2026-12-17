// The demo page embeds its fictional clips as base64 (see src/demo.ts). Cards refer to them as
// `demo:<file>`; this swaps each reference for a playable address once, before the first render.
// Plain TypeScript without JSX, so the Node tests import it directly.
import type { Issue, Payload, Video } from './feed.ts'

export type DemoMedia = NonNullable<Payload['demoMedia']>

// Safari does not play an mp4 from a data: address, so the page hands the video element a blob: URL.
export function blobUrl(base64: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
}

export function attachDemoMedia(issues: Issue[], media: DemoMedia, videoUrl: (base64: string) => string = blobUrl): Issue[] {
  const played = new Map<string, string>()
  const file = (ref?: string) => (ref?.startsWith('demo:') ? media[ref.slice(5)] && ref.slice(5) : undefined)
  const withMedia = (video: Video): Video => {
    const cover = file(video.cover)
    const play = file(video.play)
    if (play && !played.has(play)) played.set(play, videoUrl(media[play].play))
    return {
      ...video,
      cover: cover ? 'data:image/jpeg;base64,' + media[cover].cover : video.cover?.startsWith('demo:') ? undefined : video.cover,
      play: play ? played.get(play) : video.play?.startsWith('demo:') ? undefined : video.play,
    }
  }
  return issues.map((issue) => ({
    ...issue,
    mostLiked: issue.mostLiked?.map((chart) => ({ ...chart, videos: chart.videos.map(withMedia) })),
    ai: issue.ai?.map((group) => ({ ...group, monthly: group.monthly.map(withMedia) })),
  }))
}
