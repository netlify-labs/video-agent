// Thumbs up or down on music tracks (audio library items), and the videos a track is in. A person rates a track once
// per video they heard it in (from the video page or the list of videos that use it) and once in the library itself;
// changing their mind replaces their rating. A track's score is ups minus downs over every rating, so a track people
// keep turning down sinks further each time: the server's music picks (music-pick.ts) choose it less and less often,
// and stop choosing it once the score reaches BURIED_SCORE.
import type { Deps } from '../deps.js'
import { ApiError } from '../lib/errors.js'
import type { MusicRatingRow } from '../store/types.js'
import { assertCan, type Principal } from './policy.js'
import { canReadMedia } from './takes.js'
import type { JobRow, MediaRow } from './types.js'
import { canSee, loadJob, videoPageDtos } from './videos.js'

export type Thumb = 'up' | 'down'

/** At or below this score a track isn't picked for a video while any other track would do. */
export const BURIED_SCORE = -3

export interface RatingSummary {
  up: number
  down: number
  /** Ups minus downs. */
  score: number
  /** This person's rating: for the video asked about, else in the library. */
  mine: Thumb | null
}

const thumb = (v: number | undefined): Thumb | null => (v === 1 ? 'up' : v === -1 ? 'down' : null)

export function summarize(rows: MusicRatingRow[], userId: string | null, jobId = ''): RatingSummary {
  const up = rows.filter((r) => r.value > 0).length
  const down = rows.filter((r) => r.value < 0).length
  const mine = userId ? rows.find((r) => r.userId === userId && r.jobId === jobId)?.value : undefined
  return { up, down, score: up - down, mine: thumb(mine) }
}

/** Every track's score (ups minus downs); tracks without ratings are 0. */
export async function musicScores(deps: Deps, mediaIds: string[]): Promise<Record<string, number>> {
  const ids = [...new Set(mediaIds)]
  const rows = ids.length ? await deps.store.musicRatings(ids) : {}
  return Object.fromEntries(ids.map((id) => [id, summarize(rows[id] ?? [], null).score]))
}

/** The rating summaries for audio items, as this person sees them (their own library rating as `mine`). */
export async function ratingSummaries(
  deps: Deps,
  p: Principal,
  items: Pick<MediaRow, 'id' | 'kind'>[],
): Promise<Record<string, RatingSummary>> {
  const ids = items.filter((m) => m.kind === 'audio').map((m) => m.id)
  if (!ids.length) return {}
  const rows = await deps.store.musicRatings(ids)
  return Object.fromEntries(ids.map((id) => [id, summarize(rows[id] ?? [], p.userId)]))
}

async function loadTrack(deps: Deps, p: Principal, mediaId: string): Promise<MediaRow> {
  const m = await deps.store.getMedia(mediaId)
  if (!m || m.deletedAt || !(await canReadMedia(deps.store, p, m)))
    throw new ApiError('not_found', 'Media not found.')
  if (m.kind !== 'audio') throw new ApiError('invalid_request', 'Only audio tracks can be rated.')
  return m
}

/**
 * Sets (or with null clears) this person's thumbs on a track: for one video that uses it when `videoId` is given,
 * else in the library. Anyone who can see the track (and the video) can rate it.
 */
export async function rateMusic(
  deps: Deps,
  p: Principal,
  mediaId: string,
  body: { value: Thumb | null; videoId?: string | null | undefined },
): Promise<RatingSummary> {
  assertCan(p, 'video:read')
  const m = await loadTrack(deps, p, mediaId)
  const jobId = body.videoId ?? ''
  if (jobId) {
    await loadJob(deps.store, p, jobId)
    const usage = await deps.store.mediaUsage([m.id])
    if (!(usage[m.id] ?? []).includes(jobId))
      throw new ApiError('invalid_request', "That video doesn't use this track.")
  }
  const value = body.value === 'up' ? 1 : body.value === 'down' ? -1 : 0
  await deps.store.setMusicRating({
    mediaId: m.id,
    userId: p.userId,
    jobId,
    value,
    at: deps.clock.now().toISOString(),
  })
  const rows = (await deps.store.musicRatings([m.id]))[m.id] ?? []
  const summary = summarize(rows, p.userId, jobId)
  deps.log.info('music.rated', { mediaId: m.id, jobId: jobId || null, value, score: summary.score })
  return summary
}

/** A track's rating, with this person's own for one video (when given and visible) or in the library. */
export async function getMusicRating(
  deps: Deps,
  p: Principal,
  mediaId: string,
  videoId?: string,
): Promise<RatingSummary> {
  assertCan(p, 'video:read')
  const m = await loadTrack(deps, p, mediaId)
  if (videoId) await loadJob(deps.store, p, videoId)
  const rows = (await deps.store.musicRatings([m.id]))[m.id] ?? []
  return summarize(rows, p.userId, videoId ?? '')
}

/** How many videos the list of a track's videos shows at most (newest first). */
const MAX_VIDEOS = 50

/**
 * The videos this person can see that use a track (any version), newest first, with their own rating of the track in
 * each: what "Used in N videos" counts.
 */
export async function mediaVideos(deps: Deps, p: Principal, mediaId: string) {
  assertCan(p, 'video:read')
  const m = await deps.store.getMedia(mediaId)
  if (!m || m.deletedAt || !(await canReadMedia(deps.store, p, m)))
    throw new ApiError('not_found', 'Media not found.')
  const jobIds = (await deps.store.mediaUsage([m.id]))[m.id] ?? []
  const jobs: JobRow[] = []
  for (const id of jobIds) {
    const job = await deps.store.getJob(id)
    if (job && !job.deletedAt && canSee(p, job)) jobs.push(job)
  }
  jobs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id))
  const page = jobs.slice(0, MAX_VIDEOS)
  const items = await videoPageDtos(deps, p, page)
  const rows = m.kind === 'audio' ? ((await deps.store.musicRatings([m.id]))[m.id] ?? []) : []
  const ratings = Object.fromEntries(page.map((j) => [j.id, summarize(rows, p.userId, j.id).mine]))
  return {
    items,
    total: jobs.length,
    rating: m.kind === 'audio' ? summarize(rows, p.userId) : null,
    myRatings: ratings,
  }
}
