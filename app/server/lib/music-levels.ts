// How loud background music is (shared by the run prompt, the run's checks, Remotion's mix and render-job). A track
// normalized to -14 LUFS on its own plays at streaming-song loudness, which is far too loud under titles and cards, so
// the music is a bed: about -20 LUFS on its own, about -22 under a voice-over (before ducking), fading in from
// silence. render-job brings a music-only render that still comes out louder than ceilingLufs down to bedLufs.
export const MUSIC_LEVELS = {
  /** The music's integrated loudness when it's the only sound (with or without effects). */
  bedLufs: -20,
  /** The music's loudness under a voice-over, before data-va-duck dips it further. */
  underVoiceLufs: -22,
  /** The loudest a render with music and no voice may be; louder ones are brought down to bedLufs. */
  ceilingLufs: -18,
  /** The fade-in a run writes on the music layer. */
  fadeInSec: 2.5,
  /** The shortest fade-in the run's contract check accepts on the music layer. */
  minFadeInSec: 2,
} as const
