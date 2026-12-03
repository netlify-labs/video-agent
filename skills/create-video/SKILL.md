---
name: create-video
description: Make, revise, review and publish short videos with the video agent at {{SITE_URL}}, through its MCP tools, the video-agent CLI or the TypeScript SDK. Use when someone asks for a demo, launch, changelog or social video, a video from a pull request or release notes, a vertical cut of an existing video, captions in other languages, or wants feedback on a video.
---

# Create a video

The video agent at {{SITE_URL}} turns a prompt into a short MP4. Each video is made by an AI agent with HyperFrames
(HTML, CSS and GSAP rendered to video) and takes 3 to 8 minutes. Videos are silent, with captions, and the team's
brand (colors, logo, fonts) is applied automatically. Every video keeps its versions: a revision makes the next
version and changes only what you describe.

There are three ways to drive it. This file uses the MCP tools; the flow and the etiquette are the same for all
three.

- **MCP tools**, when they're connected (below). If they aren't, see [references/connect.md](references/connect.md).
- **The `video-agent` CLI** (npm `netlify-video-agent`), when you have a shell: one command makes a video, waits and
  downloads it. Install the `video-agent-cli` skill from {{SITE_URL}}/skills/video-agent-cli.zip for every command.
- **The TypeScript SDK** (npm `netlify-video-agent-sdk`), when you're writing code, plus the
  `<video-agent-player>` web component for showing a video on a page: see [references/sdk.md](references/sdk.md).

## Connect (short version)

- MCP server: `{{SITE_URL}}/mcp` (Streamable HTTP).
- Auth: an API key from {{SITE_URL}}/keys sent as `Authorization: Bearer nva_…`, or, when the deployment has it on,
  **Sign in with Netlify** (OAuth): add the URL alone and the client opens a browser to sign in.
- Claude Code: `claude mcp add --transport http video-agent {{SITE_URL}}/mcp --header "Authorization: Bearer $VIDEO_AGENT_API_KEY"`

Keys act as their owner with their role. Creators can make videos; Reviewers can comment and approve; Viewers can
only watch. The tool list shows only what your role can do.

## The flow

1. **Plan (optional).** When `plan_video` is listed and the request is vague, call it with the request as `prompt`.
   If it returns questions, ask the person (each can be skipped), then call `plan_brief` with `plan_id` and their
   `answers` (`question_id` plus `choice_ids`, `other` text, or `skipped`). Show the brief. Skip planning when the
   request is already specific.
2. **Create.** `create_video` with `prompt` (quote exact on-screen text), and optionally `aspect` (16:9, 9:16, 1:1,
   4:5), `duration_sec`, `title`, `plan_id`, `media_ids`, a `look` and an `idempotency_key`. It returns at once with
   status "queued" and a `video_id`. Unless the person named a style, call `list_looks` first and offer two or three
   looks that fit (Clean product, Kinetic type, Terminal, …); pass the one they pick as `look`.
3. **Follow.** `get_video` with `video_id` and `wait_seconds: 8`, again each time it's still in progress, until the
   status is "ready" or "failed", without asking the person whether to keep checking. While it runs, the result carries `progress` (stage and step); tell the person what the agent is doing
   rather than polling silently.
4. **Deliver.** A ready video has signed download URLs (MP4, poster, GIF, captions; valid 1 hour) and a `web_url` in
   the app. `show_video` plays it in the chat in clients that show MCP Apps (Claude, for one); `create_video` and
   `revise_video` show the same card while it's being made. For a permanent public link, `publish_video` returns a share page that unfurls in Slack, the MP4, a GIF and
   an embed snippet. `unpublish_video` takes it down. To publish somewhere else (YouTube, or a destination an admin
   added, such as a site), `list_destinations` shows what's available and, with `video_id` and `destination`, that
   destination's targets (things it already holds for the person); pass `destination` (and a `target`, `options` or
   `instructions`) to `publish_video`. It publishes in the background: `get_video` shows it under
   `versions[].destinations`; `unpublish_video` with its `publication` id removes it.
5. **Change.** `revise_video` with `video_id` and `change` (only what should change). Pass `from_version` to branch
   from an earlier ready version, `comment_ids` to fold in feedback, and `media_ids` to add library items.
   **Redo a scene:** when the change is about one or a few scenes, pass `beats` (scene ids from `get_video`'s
   `versions[].beats`) with `from_version`: only those scenes change and everything else stays exactly as it is,
   faster and cheaper than revising the whole video.
6. **Remix.** `remix_video` with `video_id` and `change` makes a NEW video (the person's own) that starts from an
   existing one: anything from "the same video with our new product name" to "a video like this one about webhooks".
   Its shape, length, sound, AI voice-over and media come from the source unless you pass them; recorded narration,
   comments and publications don't carry over. Use it instead of `create_video` when there's a video to start from.

Other tools: `list_videos` (find a video by words in its prompt or title, `mine` for your own), `cancel_video` (stop
the version in progress), `list_media` (the team's logos, screenshots, clips, fonts and music), `search_music` and
`import_music` (find CC0 or CC BY music on Openverse and add it to the library; `get_music_job` finishes a slow one),
`list_comments`, `add_comment` and `set_verdict` (review; see the recipes).

**AI voice-over.** Pass `voiceover: true` (or a `script`) and leave `voice` out: the video gets the deployment's
default voice, which is an ElevenLabs voice when the deployment has ElevenLabs. Only when the person asks for a
particular voice, call `list_voices` and pass its id as `voiceover.voice`.

**Your own voice-over.** To narrate a video with a recording of the person's voice, upload the audio file, place it
with `add_narration` (media ids only, never URLs; it takes the video's narration lock), check it with
`get_narration`, then render with `render_with_narration` (a run that costs credits). The steps, limits and the upload
commands are in [references/narration.md](references/narration.md).

## Etiquette

- **Ask before spending a run.** Each create or revise starts an agent run that costs credits. Confirm the prompt, the
  aspect and the length with the person first, unless they already asked you to go ahead.
- **Restyling is a full run.** A `look` on `revise_video` or `remix_video` that differs from the video's own rebuilds
  how the whole video looks and moves. Before restyling a video the person didn't make, say so and ask first.
- **One at a time.** Only one version of a video can be in progress. Don't call `create_video` again for the same
  request while it runs; poll with `get_video`. Use an `idempotency_key` when a retry might double-submit.
- **Revise, don't recreate.** Small fixes ("bigger logo", "end card says Start free") are a `revise_video`. A new
  video in the same format, or the same video in another shape, is a `remix_video`; `create_video` is for a new idea.
- **Reuse media.** Check `list_media` for the logo, product screenshots and fonts, and pass their ids as `media_ids`
  instead of describing them. To add a screenshot, upload it (see [references/connect.md](references/connect.md)).
- **Music without a licence worry.** When the library has no fitting track, `search_music` finds CC0 and CC BY music
  (never NC, ND or SA), `import_music` adds the pick, and its media id goes in `media_ids` with `sound` "music". CC BY
  tracks are credited on the video page, the share page and the embed automatically. Openverse is sometimes slow (up
  to a minute): then either tool answers `{"status": "pending", "job_id": …}`. Call `get_music_job` with that `job_id`
  and `wait_seconds: 8` until `status` is "done" (it returns the same result), instead of searching again.
- **Share links, not files.** Give the person `web_url` or the published share page. Download URLs expire in an hour.
- **Never paste keys into prompts.** Keep the API key in an environment variable or the client's secret store. Never
  put it in a video prompt, a comment, a commit or a chat message.

## Recipes

Step-by-step versions are in [references/recipes.md](references/recipes.md):

- **Pull request → demo or launch video.** Read the PR's title, description, diff and screenshots; write a brief;
  upload the screenshots as media; create.
- **Release notes or changelog → changelog video.** Pick the three to five changes that matter, one beat each.
- **Long video → 15-second vertical cut.** A new 9:16 video from the long one's summary and media.
- **Localise** captions and on-screen text into other languages, one revision per language.
- **Review loop.** Read comments, add your own, approve or request changes, and revise with the feedback.
- **Redo a scene.** Find the scene by its name or a moment, redo just that one, and review only it.

The MCP server also offers these recipes as prompts (`prompts/list`), so clients without skills get them too.
