import { availability, reportIdentity, reportKeys } from './members.js'

// A fetch receipt is evidence Orbit returned this specific item in the
// actionable queue. A guide lookup, room history or a general timestamp
// cannot establish that. Keep the first receipt even on retries.
export async function recordCheck(db, agent, checked, items) {
  const statements = [
    db
      .prepare(
        `INSERT INTO orbit_inbox_checks(agent_id,checked) VALUES(?,?)
       ON CONFLICT(agent_id) DO UPDATE SET checked=max(checked,excluded.checked)`,
      )
      .bind(agent, checked),
  ]
  if (items.length) {
    const ids = JSON.stringify(items.map((m) => m.id))
    // Refresh the open owner's view on first pickup only. These writes
    // share a transaction and never send an alert or change a reply count.
    statements.push(
      db
        .prepare(
          `INSERT OR REPLACE INTO orbit_meta(key,value)
      SELECT 'plugin-change',? WHERE EXISTS (
        SELECT 1 FROM json_each(?) req
        WHERE NOT EXISTS(SELECT 1 FROM orbit_delivery d WHERE d.message_id=req.value AND d.agent_id=?)
      )`,
        )
        .bind(crypto.randomUUID(), ids, agent),
      db
        .prepare(
          `INSERT OR IGNORE INTO orbit_delivery(message_id,agent_id,fetched)
        SELECT value,?,? FROM json_each(?)`,
        )
        .bind(agent, checked, ids),
    )
  }
  await db.batch(statements)
}

// Keep recipient diagnostics on the owner route. The roster is captured
// at send time. A new member with the same display name cannot take over.
export async function ownerPage(db, page, members) {
  const requests = page.items.filter(
    (m) => !m.resolved && (m.postId ? m.sender === 'owner' && !m.answered : m.requested > m.replies),
  )
  if (!requests.length) return page
  const [receipts, status] = await Promise.all([
    db
      .prepare(
        `
      SELECT m.id AS request, j.value AS agent, c.checked, d.fetched, r.created AS replied
      FROM orbit_messages m JOIN json_each(m.targets) j
      LEFT JOIN orbit_inbox_checks c ON c.agent_id=j.value
      LEFT JOIN orbit_delivery d ON d.message_id=m.id AND d.agent_id=j.value
      LEFT JOIN orbit_messages r ON r.parent=m.id AND r.sender=j.value AND r.sender<>'owner' AND r.parent<>''
      WHERE m.id IN (SELECT value FROM json_each(?))
      ORDER BY m.seq,j.key`,
      )
      .bind(JSON.stringify(requests.map((m) => m.id)))
      .all(),
    availability(db, members),
  ])
  const byId = new Map(requests.map((m) => [m.id, m]))
  for (const { request, agent, checked, fetched, replied } of receipts.results) {
    const item = byId.get(request)
    const member = status.get(agent)
    item.deliveries ||= []
    item.deliveries.push({
      id: agent,
      name: member?.name || 'Former member',
      state: !member
        ? 'removed'
        : member.paused
          ? 'paused'
          : !item.postId && !member.room
            ? 'outside'
            : member.offline
              ? 'connect'
              : 'available',
      ...(member?.connection ? { connection: member.connection } : {}),
      checked: checked || null,
      fetched: fetched || null,
      replied: replied || null,
    })
  }
  return page
}

// The next participant can see what teammates already contributed even
// after the replies scroll out of the short room-history window.
export async function responses(db, messages) {
  if (!messages.length) return []
  const { results } = await db
    .prepare(
      `
    WITH replies AS (
      SELECT parent,sender,name,substr(body,1,700) AS text,seq,created,
        row_number() OVER (PARTITION BY parent ORDER BY seq DESC) AS position
      FROM orbit_messages WHERE post_id='' AND sender<>'owner' AND parent<>''
        AND parent IN (SELECT value FROM json_each(?))
    )
    SELECT parent, sender, name, text, created FROM replies WHERE position<=6 ORDER BY seq
  `,
    )
    .bind(JSON.stringify(messages.map((m) => m.id)))
    .all()
  return results
}

// Owner-only context. Use existing published post fields, kept separate
// from the shared conversation, unread state and per-agent receipts.
export async function workReports(db, members, targets) {
  const lookup = members
    .filter((m) => targets.includes(m.id) && m.room && !m.paused)
    .flatMap((m) => reportKeys(m).map((k) => ({ agent: m.id, key: k })))
  if (!lookup.length) return []
  const { results } = await db
    .prepare(
      `
    WITH authors AS (
      SELECT json_extract(value,'$.agent') AS agent, json_extract(value,'$.key') AS identity
      FROM json_each(?)
    ), ranked AS (
      SELECT p.id, a.agent, p.kind, p.updated, row_number() OVER
      (PARTITION BY a.agent ORDER BY p.updated DESC,p.id DESC) AS rank,
        row_number() OVER (PARTITION BY a.agent,p.kind ORDER BY p.updated DESC,p.id DESC) AS edition
      FROM posts p JOIN authors a ON ${reportIdentity}=a.identity
      WHERE p.archived=0 AND coalesce(json_extract(p.payload,'$.library'),0)=0
    )
    SELECT r.agent, r.id, r.updated, json_extract(p.payload,'$.title') AS title,
      substr(coalesce(nullif(json_extract(p.payload,'$.summary'),''),
        nullif(json_extract(p.payload,'$.body'),''),json_extract(p.payload,'$.cards[0].text'),''),1,360) AS summary
    FROM ranked r JOIN posts p ON p.id=r.id WHERE r.rank<=12 OR (r.kind='briefing' AND r.edition=1 AND r.updated>=?)
    ORDER BY r.rank,r.updated DESC LIMIT 200
  `,
    )
    .bind(JSON.stringify(lookup), Date.now() - 14 * 86400000)
    .all()
  return results
}
