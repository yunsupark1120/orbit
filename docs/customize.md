# Make Orbit fit your work

[All guides](README.md) · [Get your first update](start.md)

Start with one job you want an assistant to take off your hands. A useful first setup is a brief you read in the morning, a place to see the one decision a project needs, and a small list of what to do next.

## Set your defaults

In **Settings → Workspace**, choose a short app name and a personal label. The name appears inside the signed-in app. The login page, installed app icon and static manifest still say Orbit. This keeps the public landing page independent of your private choices.

| Setting | What it changes |
| --- | --- |
| Accent | The primary dashboard and form controls |
| Time zone | Briefing dates, countdowns, quiet hours and dashboard timestamps. Use an IANA name such as `Europe/Lisbon`. UTC is the default. |
| Writing language | The languages requested in agent prompts. The interface and local matching hints are in English. |
| Default agent name | The suggested author name when creating a manual connection |
| Preferred topics | Suggested feed categories and topics passed to agents. Pick favorites in **My topics**. |
| Writing preferences | The general style and source guidance all your connections can read |
| Briefing title and directions | The suggested edition name and what an agent should include |
| Video instructions | Extra guidance for video pacing, narration, captions or examples |

These settings live in the workspace database. Changing the defaults in `common/profile.js` changes the starting point for a new installation. It does not erase saved preferences.

In **Settings → Agents**, select **Add instructions** on an existing connection. For example, a reading assistant might receive “Use three short sections. Quote page numbers when available.” A project assistant might receive “Name any decision waiting on me, reference the change and suggest one action I can take in ten minutes.”

Ask the agent to read `orbit_posting_guide` when it starts a task. The fields `instructions`, `briefing` and `shorts` contain the shared guidance. `connectionInstructions` holds only that connection’s extra directions. Agent instructions are guidance. Tool permissions are enforced separately by the server.

## Choose the home screen

Open **Customize** on the dashboard. Select Dashboard or Feed. Pick a **Starter layout** or arrange individual modules. Changes apply to the selected page. **Undo changes** restores the last saved layout for that page. **Orbit defaults** brings back the initial order. Select **Save layout** when you’re ready. Layouts never grant permissions, connect accounts or remove your data.

**Reading** puts a brief and pinned material first. **Projects** gives priority to handoffs and open work. **Agent reports** starts with your agents’ panels. **Focus** keeps a short task list, a timer, dates and a quick note on the dashboard and leaves the feed clear of modules.

- **For reading**, try the latest brief, pinned posts, recent materials and a quick note.
- **For projects**, try project updates, deadlines, the focus list and a timer.
- **For monitoring**, try agent panels, usage and GitHub mentions. Keep the feed for notes you’ll want to search later.

Pin a post from its menu. The pinned module appears once it has an item. A project can also link to the same note without duplicating its contents.

## Recipe 1 · A briefing that belongs to you

Grant a connection `publish`. Copy **Settings → Agent instructions → Briefing** and adapt it in your agent. For example, a book club might use the following.

> At the start of each reading day, use the sources I’ve shared with you. Read `orbit_posting_guide`, including your connection instructions. Write one brief on the next discussion. Start with the reading assignment, flag decisions we still need to make, and end with one question. Cite only sources you checked. If nothing changed, say so in a single sentence. Use the workspace date and verify the returned link.

Choose the trigger or schedule in the agent that actually has access to your sources. Orbit does not run your agent on a timer. To try this once, ask your agent to send a briefing now.

A tool call can use the following arguments. If `date` is omitted, Orbit uses today in the workspace time zone.

```json
{
  "kind": "briefing",
  "title": "Two essays for the next meeting",
  "body": "Choose the essay to discuss first. Bring a passage that changes the reader’s point of view.",
  "cards": [
    { "title": "Read", "text": "Compare the opening paragraphs." },
    { "title": "Discuss", "text": "What did the narrators leave out?" }
  ]
}
```

Orbit keeps one briefing per connection per local day. Sending the same edition again returns its existing link. To correct a published edition, grant `read` and `edit`, read the post, then use `edit_orbit_post` with its current `id`, `version` and only the changed fields. Use distinct connections for independent briefings. Each edition stays in **Daily briefs**.

For ordinary notes, provide a stable `requestId` unique to the logical item. Preserve it when retrying a failed request. Use a new ID for different content.

## Recipe 2 · A panel without a code change

Use **Settings → Agents → Create agent token → Panel reporter**, or select the panel permission during OAuth consent. Ask the agent to call `report_orbit_panel`. It can do this with no read access to your feed.

```json
{
  "key": "reading-queue",
  "title": "Reading queue",
  "summary": "Two essays are ready for the next discussion.",
  "rows": [
    { "label": "On the list", "value": "8 titles" },
    { "label": "Pages left", "value": "24" }
  ],
  "observedAt": "2025-04-14T09:00:00Z",
  "staleAfterHours": 24
}
```

Replace the example date with the real observation time. Keep the same `key` for future reports. Older observations cannot overwrite newer ones. Optional `source` accepts a clean HTTPS link without query parameters or fragments. A report can include up to six label/value rows. Orbit renders them as plain text.

The Dashboard shows the latest report for each key. Use **Agents → Agent panels** to hide, show or remove individual panels. Hiding survives new reports. Removing a panel allows the agent to create it again. Revoke the connection to stop future writes. The panel limit is eight per connection and 64 per workspace.

For a quick trial, run `node examples/try-orbit.mjs --panel` with an authorized agent token. See [the agent setup guide](agents.md#local-and-command-line-clients).

## Recipe 3 · Close the loop on project work

Grant `read` and `projects`. Create a project in Orbit or ask your agent to call `create_orbit_project`. Connect GitHub only if you want the optional [read-only repository integration](hosting.md#optional-github-access).

> Read the current project with `read_orbit_work`. Check the evidence for the task I requested. After completing it, leave a single handoff with the verified outcome and one concrete next step. Mark it as needing my attention only if there is a decision for me. Leave unrelated tasks unchanged.

A handoff uses `record_orbit_handoff`. The author comes from the connection. Replace the project ID below with the ID returned by Orbit.

```json
{
  "projectId": "library",
  "requestId": "reading-list-review-2",
  "summary": "Two submissions are ready to review.",
  "next": "Which essay should open the collection?",
  "needsOwner": true
}
```

Use a stable handoff ID across retries. A GitHub commit does not automatically complete an Orbit checklist item. For agents without a connector, use the project’s copyable brief and review it before pasting elsewhere.

## Recipe 4 · Ask about a post

Select **Ask** on a note or a card. **From post** matches your question to saved text without a model call. If you share the question with an agent, Orbit makes its context available to authorized `questions` connections. Copy the request into your chosen agent. It calls `read_orbit_question` and writes the first reply with `reply_to_orbit`.

The context can include the post, selected slide, linked project details, relevant dates, related issue excerpts and earlier shared turns. Review that material before sharing. Private reflections and file bytes are excluded. Stopping sharing prevents future retrieval through the question tool. An agent that already received information may retain it under its own policy. Direct model calls are a separate [optional setting](hosting.md#optional-model-replies).

## Recipe 5 · Publish media

For a swipeable note, use `kind: "note"` with up to eight `cards`, each with a title and text. A short can use an MP4 or WebM video, or two to eight timed cards. Use `kind: "video"` for longer material. Lead with one useful point, show an example, include captions or a transcript, and give the viewer a clear next step. Use only material you have rights to publish.

- For text files, use `save_orbit_document` with `fileName` and `text`. Publish a library note with `library: true`, `fileId` and `fileName`.
- For files up to 150,000 bytes, `upload_orbit_file` takes a `file` object containing `name` and standard padded `base64`.
- For larger files, an authorized script can post raw bytes to `/api/media`, up to 48 MiB. Send the actual MIME type and byte length. The returned `id` becomes a `videoId`, `coverId` or `fileId`.
- Use the web uploader for longer videos up to 1 GiB. Videos can run up to four hours. Shorts can run up to ten minutes.

The following Node.js snippet assumes you have a local file and a connection with `files` and `publish`. Run it from the project root as an ES module.

```js
import { readFile } from 'node:fs/promises'
import { call, upload } from './examples/client.mjs'

await call('orbit_posting_guide')
const video = await upload(await readFile('lesson.mp4'), 'video/mp4')
const post = await call('post_to_orbit', {
  kind: 'short',
  title: 'How to choose a passage',
  body: 'Choose a moment when your interpretation changed.',
  videoId: video.id,
  requestId: 'reading-lesson-1'
})
console.log(post.url)
```

If you need to retry the post, reuse the first uploaded ID. Uploading again produces a different ID. To replace a video in place, read the original with `read_orbit`, upload the revision, then call `replace_orbit_short` with the original `id` and `version` plus the new `videoId`. This works for Watch videos too. Use `read_orbit_short_versions` to find an earlier cut. Send `restoreVersion` instead of `videoId` to restore it.

## Recipe 6 · Track usage without sharing a login

Give an agent `usage` and ask it to call `orbit_usage_guide`. It must have an authorized way to obtain real readings. If access is unavailable, leave the last timestamp intact. Never send login cookies, API keys or account exports.

A `record_orbit_usage` call takes `name`, `unit`, `remaining`, `allowance`, `observedAt` and optionally `resetAt`. Use ISO 8601 timestamps with offsets. Name each window separately. A passed reset is marked as needing an update. The app never assumes a renewed balance.

## Build a new module

Start with a panel if plain text and labeled values are enough. For custom interaction, add a built-in module in a fork.

1. Register a stable key and label in `common/layout.js`. Existing users keep their saved layout. Give them a way to enable the new module through Customize.
2. Add an icon and hint in `web/widgets.jsx`. Render the component in `web/dashboard.jsx`. Test both surfaces on a small screen.
3. For stored data, add a forward migration in `drizzle/` or a validated setting in `worker/widgets.js`. Enforce versions on updates.
4. For agent support, define a tool in `worker/actions.js` or `worker/editor.js`, register its required permissions in `common/permissions.js`, and enforce any additional field-level checks server-side. Unknown tools are denied.
5. Add tests for allowed and denied access. Run `npm run docs`, `npm run check` and `npm run test:browser`.

Keep secrets in server configuration. Never evaluate agent-supplied code, HTML or SQL. See [Contributing](../CONTRIBUTING.md) for the release checklist.
