import { postById, requireValue, editPost, getId } from './model.js'
import { storeFile } from './attachments.js'
import { SITE } from './guide.js'

async function short(db, id) {
  const post = await postById(db, id, false)
  requireValue(['short', 'video'].includes(post.kind), 'Choose an Orbit short.')
  return post
}
function preview({ videoId, duration, cards, removedAt }) {
  if (removedAt) return { type: 'removed', removedAt }
  const src = videoId ? '/media/' + videoId : null
  return {
    type: src ? 'video' : 'cards',
    videoId,
    duration,
    ...(src ? { play: SITE + src } : { cardCount: cards?.length, firstCard: cards?.[0]?.title }),
  }
}
export async function shortVersions(db, { id, beforeVersion, limit = 10 }) {
  const p = await short(db, id)
  const { results } = await db
    .prepare(
      'SELECT version,replaced,media FROM orbit_short_versions WHERE post_id=? AND version<? ORDER BY version DESC LIMIT ?',
    )
    .bind(id, Math.min(beforeVersion ?? p.version, p.version), limit + 1)
    .all()
  const versions = results.slice(0, limit).map(({ version, replaced, media }) => ({
    version,
    replacedAt: new Date(replaced).toISOString(),
    ...preview(JSON.parse(media)),
  }))
  return {
    id,
    title: p.title,
    url: p.url,
    version: p.version,
    current: preview(p),
    versions,
    nextBeforeVersion: results.length > limit ? versions.at(-1).version : null,
  }
}
export async function replaceShort(db, args, resources) {
  const { id, version, file, restoreVersion, transcript, restoreTranscript } = args
  const old = await short(db, id)
  requireValue(
    old.kind === 'video' || args.duration === undefined || args.duration <= 600,
    'A duration of at most 600 seconds is required for a short.',
  )
  requireValue(
    old.version === version,
    'This short changed. Read the current version before replacing it.',
    409,
  )
  requireValue(
    [args.videoId, file, restoreVersion].filter((v) => v !== undefined).length === 1,
    'Choose exactly one of file, videoId or restoreVersion.',
  )
  requireValue(
    !restoreTranscript || (restoreVersion && transcript === undefined),
    'Use restoreTranscript only with an earlier version and without a new transcript.',
  )
  let restore,
    videoId = args.videoId
  if (restoreVersion !== undefined) {
    requireValue(
      Number.isSafeInteger(restoreVersion) && restoreVersion > 0,
      'Choose an earlier version.',
    )
    const row = await db
      .prepare('SELECT media FROM orbit_short_versions WHERE post_id=? AND version=?')
      .bind(id, restoreVersion)
      .first()
    requireValue(row, 'This version is unavailable for that short.', 404)
    restore = JSON.parse(row.media)
    videoId = restore.videoId
  } else {
    if (file) videoId = (await storeFile(db, { file, videoOnly: true }, resources)).videoId
    getId(videoId)
  }
  const noChange =
    videoId === old.videoId &&
    (!!videoId || JSON.stringify(restore?.cards) === JSON.stringify(old.cards))
  requireValue(!noChange, 'That cut is already active. Use edit_orbit_post for caption changes.', 409)
  const next = {
    ...old,
    videoId,
    duration: restore?.duration ?? args.duration,
    body: restoreTranscript ? restore.body : (transcript ?? old.body),
    cards: restore?.cards ?? old.cards,
  }
  const post = await editPost(db, id, next, { bucket: resources.bucket })
  requireValue(
    post.version === version + 1 && post.videoId === videoId,
    'The short changed again. Read it back before continuing.',
    409,
  )
  return {
    verified: true,
    id,
    title: post.title,
    url: post.url,
    version: post.version,
    previousVersion: version,
    restoredFrom: restoreVersion,
    ...preview(post),
  }
}
