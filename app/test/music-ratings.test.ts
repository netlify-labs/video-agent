// Music ratings (app/server/domain/music-ratings.ts): thumbs up or down on audio tracks, per video or in the library,
// shown on media items, and the list of videos that use an item ("Used in N videos").
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { summarize } from '../server/domain/music-ratings.js'
import type { TestDeps } from './fakes.js'
import { harness, png, PROMPT, upload, type Harness } from './helpers.js'

let current: TestDeps | null = null
vi.mock('@netlify/blobs', async () => (await import('./edge.js')).fakeBlobsModule(() => current?.blobs))

const MP3 = new Uint8Array(readFileSync(new URL('./fixtures/audio/tone.mp3', import.meta.url)))

beforeEach(() => vi.stubGlobal('Netlify', { env: { get: () => undefined } }))
afterEach(() => {
  vi.unstubAllGlobals()
  current = null
})

const rate = (h: Harness, as: string, id: string, body: unknown) =>
  h.call('PUT', `/api/v1/media/${id}/rating`, { as, body })
const video = async (h: Harness, mediaIds: string[]) =>
  (
    await h.json<{ id: string }>(
      await h.call('POST', '/api/v1/videos', {
        as: h.member,
        body: { prompt: PROMPT, sound: 'music', mediaIds },
      }),
    )
  ).id

describe('summarize', () => {
  it('counts ups and downs and finds your rating for the video asked about', () => {
    const row = (userId: string, jobId: string, value: number) => ({
      mediaId: 'm',
      userId,
      jobId,
      value,
      updatedAt: '',
    })
    const rows = [row('a', '', 1), row('a', 'v1', -1), row('b', 'v1', -1), row('c', 'v2', -1)]
    expect(summarize(rows, 'a')).toEqual({ up: 1, down: 3, score: -2, mine: 'up' })
    expect(summarize(rows, 'a', 'v1')).toMatchObject({ mine: 'down' })
    expect(summarize(rows, 'a', 'v2')).toMatchObject({ mine: null })
  })
})

describe('rating a track', () => {
  it('in the library and per video, replacing your own rating, and shows the total on the item', async () => {
    const h = harness()
    current = h.deps
    const track = await h.json<{ id: string; rating: unknown }>(
      await upload(h, h.member, MP3, 'filename=bed.mp3'),
    )
    expect(track.rating).toEqual({ up: 0, down: 0, score: 0, mine: null })
    const vid = await video(h, [track.id])
    expect(await h.json(await rate(h, h.member, track.id, { value: 'up' }))).toEqual({
      up: 1,
      down: 0,
      score: 1,
      mine: 'up',
    })
    // A second rating from the same person for a video is its own rating; changing it replaces it.
    await rate(h, h.member, track.id, { value: 'up', videoId: vid })
    expect(await h.json(await rate(h, h.member, track.id, { value: 'down', videoId: vid }))).toEqual({
      up: 1,
      down: 1,
      score: 0,
      mine: 'down',
    })
    await rate(h, h.admin, track.id, { value: 'down', videoId: vid })
    const item = await h.json<{ rating: unknown }>(
      await h.call('GET', `/api/v1/media/${track.id}`, { as: h.member }),
    )
    expect(item.rating).toEqual({ up: 1, down: 2, score: -1, mine: 'up' })
    // Clearing yours.
    expect(await h.json(await rate(h, h.member, track.id, { value: null }))).toMatchObject({
      up: 0,
      down: 2,
      mine: null,
    })
    const list = await h.json<{ items: { id: string; rating: { score: number } | null }[] }>(
      await h.call('GET', '/api/v1/media?kind=audio', { as: h.member }),
    )
    expect(list.items.find((m) => m.id === track.id)?.rating?.score).toBe(-2)
  })

  it("refuses images, a video that doesn't use the track, and a track nobody can see", async () => {
    const h = harness()
    current = h.deps
    const track = await h.json<{ id: string }>(await upload(h, h.member, MP3, 'filename=bed.mp3'))
    const other = await h.json<{ id: string }>(await upload(h, h.member, MP3, 'filename=other.mp3'))
    const image = await h.json<{ id: string; rating: unknown }>(await upload(h, h.member, png()))
    expect(image.rating).toBeNull()
    expect((await rate(h, h.member, image.id, { value: 'up' })).status).toBe(400)
    const vid = await video(h, [other.id])
    expect((await rate(h, h.member, track.id, { value: 'up', videoId: vid })).status).toBe(400)
    expect((await rate(h, h.member, 'med_nope', { value: 'up' })).status).toBe(404)
    expect((await rate(h, h.member, track.id, { value: 'meh' })).status).toBe(400)
  })
})

describe('the videos that use an item', () => {
  it('lists the videos you can see, newest first, with your rating in each', async () => {
    const h = harness()
    current = h.deps
    const track = await h.json<{ id: string }>(await upload(h, h.member, MP3, 'filename=bed.mp3'))
    const first = await video(h, [track.id])
    h.deps.clock.advance(60_000)
    const second = await video(h, [track.id])
    // A private video of the admin's that uses it too: the member never sees it.
    const hidden = (
      await h.json<{ id: string }>(
        await h.call('POST', '/api/v1/videos', {
          as: h.admin,
          body: { prompt: PROMPT, sound: 'music', mediaIds: [track.id], private: true },
        }),
      )
    ).id
    await h.drive(4)
    await rate(h, h.member, track.id, { value: 'down', videoId: first })
    const r = await h.json<{
      items: { id: string; title: string }[]
      total: number
      myRatings: Record<string, string | null>
    }>(await h.call('GET', `/api/v1/media/${track.id}/videos`, { as: h.member }))
    expect(r.items.map((v) => v.id)).toEqual([second, first])
    expect(r.total).toBe(2)
    expect(r.myRatings).toEqual({ [second]: null, [first]: 'down' })
    const item = await h.json<{ usedIn: number }>(
      await h.call('GET', `/api/v1/media/${track.id}`, { as: h.member }),
    )
    expect(item.usedIn).toBe(2)
    const admin = await h.json<{ items: { id: string }[] }>(
      await h.call('GET', `/api/v1/media/${track.id}/videos`, { as: h.admin }),
    )
    expect(admin.items.map((v) => v.id)).toContain(hidden)
  })
})
