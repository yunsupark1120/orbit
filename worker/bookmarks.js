import { obj, str, getId, requireValue, postById } from './model.js'

// This index belongs to the signed-in owner. Keep private collection names
// and membership out of shared post payloads and agent tools.
export async function bookmarks(db) {
  const [groups, posts] = await Promise.all([
    db.prepare('SELECT id,title FROM orbit_collections ORDER BY created DESC,id').all(),
    db
      .prepare(
        'SELECT id,saved_at AS at,saved_groups AS groups_json FROM posts WHERE saved=1 ORDER BY saved_at DESC,created DESC,id DESC',
      )
      .all(),
  ])
  return {
    groups: groups.results,
    items: posts.results.map(({ id, at, groups_json }) => ({
      id,
      at,
      groups: JSON.parse(groups_json),
    })),
  }
}
const removeGroup = `COALESCE((SELECT json_group_array(value) FROM json_each(saved_groups) WHERE value<>?),'[]')`
function groupName(input) {
  const title = str(input, 'Collection name', 52, true).normalize('NFC').replace(/\s+/g, ' ')
  requireValue(
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(title),
    'Choose a different collection name.',
  )
  return [title, title.normalize('NFKC').toLowerCase()]
}
function assign(db, postId, group, add, normalized = null) {
  // A concurrent add/remove affects only this collection. Adding saves
  // the post and its membership in the same write.
  return db
    .prepare(
      `UPDATE posts SET ${
        add
          ? `saved_at=CASE WHEN saved=1 THEN saved_at ELSE ? END,saved=1,
       saved_groups=CASE WHEN EXISTS (SELECT 1 FROM json_each(saved_groups) WHERE value=?)
         THEN saved_groups ELSE json_insert(saved_groups,'$[#]',?) END`
          : 'saved_groups=' + removeGroup
      }
    WHERE id=? AND EXISTS (SELECT 1 FROM orbit_collections WHERE id=? AND (? IS NULL OR normalized=?))`,
    )
    .bind(...(add ? [Date.now(), group, group] : [group]), postId, group, normalized, normalized)
}
export async function editBookmarks(db, input) {
  requireValue(obj(input), 'Choose a saved item.')
  const { action } = input
  if (action === 'list') return { bookmarks: await bookmarks(db) }
  const id = getId(input.id)
  let postId
  if (action === 'create') {
    const [title, key] = groupName(input.title)
    postId = input.postId == null ? null : getId(input.postId)
    const work = [
      db
        .prepare(
          `INSERT OR IGNORE INTO orbit_collections(id,title,normalized,created)
      SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM orbit_collections)<100 AND
      (? IS NULL OR EXISTS(SELECT 1 FROM posts WHERE id=?))`,
        )
        .bind(id, title, key, Date.now(), postId, postId),
    ]
    if (postId) work.push(assign(db, postId, id, true, key))
    const [saved, added] = await db.batch(work)
    if (!saved.meta.changes) {
      const same = await db
        .prepare('SELECT 1 FROM orbit_collections WHERE id=? AND normalized=?')
        .bind(id, key)
        .first()
      requireValue(same, 'Choose a unique name. You can have up to 100 collections.', 409)
    }
    if (postId) requireValue(added?.meta.changes, 'The post is unavailable.', 404)
  } else if (action === 'rename') {
    const [title, key] = groupName(input.title)
    const saved = await db
      .prepare('UPDATE OR IGNORE orbit_collections SET title=?,normalized=? WHERE id=?')
      .bind(title, key, id)
      .run()
    requireValue(saved.meta.changes, 'Choose a unique name for an existing collection.', 409)
  } else if (action === 'delete') {
    await db.batch([
      db.prepare('DELETE FROM orbit_collections WHERE id=?').bind(id),
      db
        .prepare(
          `UPDATE posts SET saved_groups=${removeGroup} WHERE saved=1 AND EXISTS
        (SELECT 1 FROM json_each(saved_groups) WHERE value=?)`,
        )
        .bind(id, id),
    ])
  } else if (action === 'membership') {
    postId = getId(input.postId)
    requireValue(typeof input.add === 'boolean', 'Choose whether to add the post.')
    const done = await assign(db, postId, id, input.add).run()
    requireValue(done.meta.changes, 'Refresh to check this post and collection.', 409)
  } else if (action === 'restore') {
    postId = id
    requireValue(Array.isArray(input.groups) && input.groups.length <= 100, 'Choose valid collections.')
    const groups = JSON.stringify(input.groups.map(getId))
    const at =
      Number.isSafeInteger(input.at) && input.at >= 0 && input.at <= Date.now() ? input.at : Date.now()
    // Don't overwrite a newer save on another device or bring back a
    // collection that was removed during the undo window.
    const done = await db
      .prepare(
        `UPDATE posts SET saved=1,saved_at=?,
      saved_groups=(SELECT json_group_array(id) FROM orbit_collections WHERE id IN (SELECT value FROM json_each(?)))
      WHERE saved=0 AND id=?`,
      )
      .bind(at, groups, id)
      .run()
    requireValue(done.meta.changes, 'This bookmark changed. Refresh to check it.', 409)
  } else requireValue(false, 'Choose a collection action.')
  return { bookmarks: await bookmarks(db), ...(postId ? { post: await postById(db, postId) } : {}) }
}
