// Rating music tracks and seeing where they're used. Thumbs up or down on a track, in the library or for one video it
// plays in: a track people turn down is picked less often for new videos' music, and not at all once it scores -3
// or lower (app/server/domain/music-ratings.ts). "Used in N videos" opens the videos that use an item, each playable
// in place and rateable for that video.
import {
  ActionIcon,
  Anchor,
  Card,
  Group,
  Loader,
  Modal,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core'
import {
  IconPlayerPlayFilled,
  IconThumbDown,
  IconThumbDownFilled,
  IconThumbUp,
  IconThumbUpFilled,
} from '@tabler/icons-react'
import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { $api, fetchClient, type Version, type Video } from '../api/client'
import type { paths } from '../api/schema'
import { AudioPlayer } from './AudioPlayer'
import { duration, relativeTime, showError, VersionImage } from './bits'

type Media = paths['/api/v1/media/{id}']['get']['responses'][200]['content']['application/json']
export type Rating = NonNullable<Media['rating']>
type Thumb = NonNullable<Rating['mine']>

/**
 * Thumbs up and down with their counts. The click shows at once and is saved in the background; pressing your own
 * thumb again clears it.
 */
export function MusicThumbs(props: {
  mediaId: string
  rating: Rating
  /** Rate the track for this video; without it, in the library. */
  videoId?: string
  size?: 'xs' | 'sm'
  onRated?: (r: Rating) => void
}) {
  const [rating, setRating] = useState(props.rating)
  const [saving, setSaving] = useState(false)
  useEffect(() => {
    setRating(props.rating)
  }, [props.rating])
  const qc = useQueryClient()
  const rate = async (t: Thumb) => {
    const value = rating.mine === t ? null : t
    const before = rating
    // Optimistic: move this person's own vote.
    const up = rating.up - Number(rating.mine === 'up') + Number(value === 'up')
    const down = rating.down - Number(rating.mine === 'down') + Number(value === 'down')
    setRating({ up, down, score: up - down, mine: value })
    setSaving(true)
    const { data, error } = await fetchClient.PUT('/api/v1/media/{id}/rating', {
      params: { path: { id: props.mediaId } },
      body: { value, ...(props.videoId ? { videoId: props.videoId } : {}) },
    })
    setSaving(false)
    if (error) {
      setRating(before)
      showError(error)
      return
    }
    setRating(data)
    props.onRated?.(data)
    void qc.invalidateQueries({ queryKey: ['get', '/api/v1/media'] })
  }
  const size = props.size ?? 'sm'
  const icon = size === 'xs' ? 14 : 16
  const where = props.videoId ? 'in this video' : 'in the library'
  return (
    <Group
      gap={4}
      wrap="nowrap"
      data-testid={`rating-${props.mediaId}${props.videoId ? `-${props.videoId}` : ''}`}
    >
      <Tooltip label={rating.mine === 'up' ? 'Clear your thumbs up' : `Good music ${where}`}>
        <ActionIcon
          variant={rating.mine === 'up' ? 'light' : 'subtle'}
          color={rating.mine === 'up' ? 'teal' : 'gray'}
          size={size}
          aria-label="Thumbs up"
          aria-pressed={rating.mine === 'up'}
          disabled={saving}
          onClick={(e) => {
            e.stopPropagation()
            void rate('up')
          }}
        >
          {rating.mine === 'up' ? <IconThumbUpFilled size={icon} /> : <IconThumbUp size={icon} />}
        </ActionIcon>
      </Tooltip>
      <Text size="xs" c="var(--va-muted)" className="num" miw={8} aria-label={`${rating.up} up`}>
        {rating.up}
      </Text>
      <Tooltip
        label={rating.mine === 'down' ? 'Clear your thumbs down' : `Bad music ${where}: picked less often`}
      >
        <ActionIcon
          variant={rating.mine === 'down' ? 'light' : 'subtle'}
          color={rating.mine === 'down' ? 'red' : 'gray'}
          size={size}
          aria-label="Thumbs down"
          aria-pressed={rating.mine === 'down'}
          disabled={saving}
          onClick={(e) => {
            e.stopPropagation()
            void rate('down')
          }}
        >
          {rating.mine === 'down' ? <IconThumbDownFilled size={icon} /> : <IconThumbDown size={icon} />}
        </ActionIcon>
      </Tooltip>
      <Text size="xs" c="var(--va-muted)" className="num" miw={8} aria-label={`${rating.down} down`}>
        {rating.down}
      </Text>
    </Group>
  )
}

/** "Used in N videos" as a button that opens the list of those videos; plain text when nothing uses it. */
export function UsedInButton({
  m,
  label,
}: {
  m: Pick<Media, 'id' | 'title' | 'filename' | 'usedIn'>
  label: string
}) {
  const [open, setOpen] = useState(false)
  if (!m.usedIn)
    return (
      <Text size="sm" c="var(--va-muted)" className="num" data-testid={`used-${m.id}`}>
        {label}
      </Text>
    )
  return (
    <>
      <UnstyledButton
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
        aria-label={`${label}: show them`}
        data-testid={`used-${m.id}`}
      >
        <Text size="sm" c="var(--va-accent)" className="num" td="underline">
          {label}
        </Text>
      </UnstyledButton>
      <Modal
        opened={open}
        onClose={() => {
          setOpen(false)
        }}
        title={`Videos that use ${m.title ?? m.filename}`}
        size="lg"
        onClick={(e) => {
          e.stopPropagation()
        }}
      >
        {open ? <TrackVideos mediaId={m.id} /> : null}
      </Modal>
    </>
  )
}

const readyVersion = (v: Video): Version | undefined => v.versions.find((x) => x.status === 'ready')

/** The videos that use an item, newest first: poster, title, a play button and (for audio) your thumbs per video. */
function TrackVideos({ mediaId }: { mediaId: string }) {
  const q = $api.useQuery('get', '/api/v1/media/{id}/videos', { params: { path: { id: mediaId } } })
  const [playing, setPlaying] = useState<string | null>(null)
  if (q.isPending) return <Loader size="sm" />
  if (!q.data)
    return (
      <Text size="sm" c="red">
        Couldn't load the videos.
      </Text>
    )
  const { items, total, rating, myRatings } = q.data
  if (!items.length)
    return (
      <Text size="sm" c="var(--va-muted)">
        No videos you can see use it.
      </Text>
    )
  return (
    <Stack gap="sm" data-testid="track-videos">
      {rating ? (
        <Text size="xs" c="var(--va-faint)">
          Rate the music in each video: tracks people turn down are picked less often for new videos.
        </Text>
      ) : null}
      {items.map((v) => {
        const ready = readyVersion(v)
        const mine = myRatings[v.id] ?? null
        return (
          <Card key={v.id} padding="xs" withBorder data-testid={`track-video-${v.id}`}>
            <Group wrap="nowrap" align="flex-start" gap="sm">
              <UnstyledButton
                w={128}
                style={{ flex: 'none', position: 'relative', aspectRatio: '16 / 9', overflow: 'hidden' }}
                aria-label={`Play ${v.title}`}
                disabled={!ready}
                onClick={() => {
                  setPlaying(playing === v.id ? null : v.id)
                }}
              >
                {ready ? (
                  <>
                    <div className="va-poster" style={{ width: '100%', height: '100%' }}>
                      <VersionImage videoId={v.id} v={ready} file="poster" sizes="128px" />
                    </div>
                    <IconPlayerPlayFilled
                      size={22}
                      color="white"
                      style={{
                        position: 'absolute',
                        inset: 0,
                        margin: 'auto',
                        filter: 'drop-shadow(0 1px 2px rgba(0,0,0,.6))',
                      }}
                    />
                  </>
                ) : (
                  <Text size="xs" c="var(--va-faint)">
                    Not ready
                  </Text>
                )}
              </UnstyledButton>
              <Stack gap={2} miw={0} style={{ flex: 1 }}>
                <Anchor component={Link} to={`/videos/${v.id}`} size="sm" fw={500} lineClamp={1}>
                  {v.title}
                </Anchor>
                <Text size="xs" c="var(--va-faint)" className="num">
                  {[
                    v.owner.name ?? v.owner.email?.split('@')[0],
                    relativeTime(v.updatedAt),
                    ready?.output ? duration(ready.output.durationSec) : null,
                    v.versions.length > 1 ? `${v.versions.length} versions` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                {rating ? (
                  <MusicThumbs
                    mediaId={mediaId}
                    videoId={v.id}
                    size="xs"
                    rating={{ ...rating, mine }}
                    onRated={() => void q.refetch()}
                  />
                ) : null}
              </Stack>
            </Group>
            {playing === v.id && ready ? (
              // The video's own file, from the start, with its sound.
              <video
                src={ready.links.video}
                controls
                autoPlay
                playsInline
                style={{ width: '100%', marginTop: 8, borderRadius: 4, background: 'black' }}
                data-testid={`track-video-player-${v.id}`}
              />
            ) : null}
          </Card>
        )
      })}
      {total > items.length ? (
        <Text size="xs" c="var(--va-faint)">
          Showing the newest {items.length} of {total}.
        </Text>
      ) : null}
    </Stack>
  )
}

/** On a ready version with library music: the track, a player for it, and your thumbs for it in this video. */
export function VersionMusic({ videoId, mediaId }: { videoId: string; mediaId: string }) {
  const item = $api.useQuery('get', '/api/v1/media/{id}', { params: { path: { id: mediaId } } })
  const rating = $api.useQuery('get', '/api/v1/media/{id}/rating', {
    params: { path: { id: mediaId }, query: { videoId } },
  })
  if (!item.data || !rating.data) return null
  const m = item.data
  return (
    <Card data-testid="version-music">
      <Text fw={600}>How's the music?</Text>
      <Text size="sm" c="var(--va-muted)" lineClamp={2} title={m.title ?? m.filename} mb={6}>
        {m.title ?? m.filename}
      </Text>
      <Group justify="space-between" gap="xs" wrap="wrap">
        {m.urls ? (
          <AudioPlayer src={m.urls.file} name={m.title ?? m.filename} durationSec={m.durationSec} />
        ) : null}
        <MusicThumbs mediaId={mediaId} videoId={videoId} rating={rating.data} />
      </Group>
      <Text size="xs" c="var(--va-faint)" mt={6}>
        Tracks people turn down are picked less often for new videos; liked ones that fit are picked first.
      </Text>
    </Card>
  )
}
