import { profile } from '../common/profile.js'
import { statusLine } from '../common/work.js'
import { githubRefs, findDates, countdown } from '../common/context.js'

// Exact matches from the private source material. Never label a match as a model reply.
const stop = new Set(
  'a the as at is or by of to how do does did an any are for from have has on our his her its it s their they this that and will was can in with for where who which been before about you your more us what when why we me my would if could should some there these tell she him explain give please i be still show me'.split(
    ' ',
  ),
)
function words(value) {
  return [
    ...new Set(
      (value.toLocaleLowerCase().match(/#?\d+(?:\.\d+)?%?|[\p{L}]+/gu) || [])
        .map((s) => s.replace(/^#/, ''))
        .filter((t) => t && !stop.has(t)),
    ),
  ]
}
const groups = [
  /\b(remaining|remain|unclear|unknown|open|unresolved|unconfirmed|pending|blockers?|left|todo|next|check|confirm|outstanding|risks?|yet|unanswered|unproven)\b/iu,
  /\b(timing|minutes?|seconds?|hours?|duration|how long|took|runtime|speed)\b/iu,
  /\b(hardware|gpu|rtx|cpu|devices?|memory|ram|vram)\b/iu,
  /\b(accuracy|percent|score|matched|result|results|performance|achieved|reproduced|metric|numbers?)\b|%/iu,
  /\b(reproduce|reproduction|replay|run|offline|reproduced|container|running)\b/iu,
  /\b(evidence|verify|verified|verification|confirm|prove|proof|established|proven|gain|measure|known|unknown)\b/iu,
  /\b(difference|compare|method|comparing|compared|contrast|against|vs|baseline)\b/iu,
  /\b(cause|reason|because|why|impact|effect|means|matter|matters)\b/iu,
  /\b(when|dates?|deadline|due|submit|submission|schedule|meeting|time|cutoff)\b/iu,
]
const clip = (s, n = 640) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s)
function rowsFor(p) {
  const rows = []
  if (p.summary) rows.push({ label: 'Summary', text: p.summary })
  for (const [i, card] of p.cards.entries())
    rows.push({ label: 'Card ' + (i + 1) + ' · ' + card.title, text: card.text, card: i + 1 })
  for (const paragraph of (p.body || '').split(/\n+/)) {
    const units = paragraph.length > 500 ? paragraph.split(/(?<=[.!?。])\s+/u) : [paragraph]
    for (const unit of units) {
      for (let i = 0; i < unit.length; i += 600) {
        const text = unit.slice(i, i + 600).trim()
        if (text) rows.push({ label: p.kind === 'short' ? 'Transcript' : 'Notes', text })
      }
    }
  }
  return rows
}

export function sourceAnswer(
  { post: p, dates, projects, today, github: observations },
  question,
  slide = 0,
  previous = '',
) {
  const rows = rowsFor(p)
  const q = question.trim()
  const github = observations || githubRefs(p)
  const issueNumbers = [...q.matchAll(/(?:#|issue\s*|pr\s*)(\d+)/giu)].map((x) => x[1])
  const refs = github.filter((r) => !issueNumbers.length || issueNumbers.includes(r.number))
  const links = refs.length ? refs.map((r) => r.url) : p.sources
  const reply = (parts, notice = '', sources = links.slice(0, 4)) => ({ parts, notice, sources })
  const current =
    /\b(latest|newest|currently|right now|live status|as of now|(?:fixed|resolved|merged|closed|open|updated) (?:yet|now|today)|still open|since then|new comments?|up.to.date)\b/iu.test(
      q,
    )
  const statuses = refs.filter((r, i) => r.savedStatus && refs.findIndex((g) => g.id === r.id) === i)
  if (
    statuses.length &&
    (/\b(status|merged|closed|checks|ci|conflicts?|approved|reviewed|resolved|since then|still open)\b/iu.test(
      q,
    ) ||
      /\b(?:is|was|has|did)\b.*\b(?:open|merge|pass|fail)\b/iu.test(q)) &&
    !/\b(comments?|discussion|replies)\b/iu.test(q)
  ) {
    const missing = refs.some((r) => !r.savedStatus)
    return reply(
      statuses
        .slice(0, 4)
        .map((r) => ({ label: r.repo + ' · ' + r.savedStatus.name, text: statusLine(r.savedStatus) })),
      missing
        ? 'Some sources have no saved status. Open GitHub for the latest activity.'
        : 'From the last GitHub check in Projects. Refresh there for changes since then.',
      statuses.slice(0, 4).map((r) => r.url),
    )
  }
  if (current)
    return reply(
      [],
      'This is a saved snapshot. Ask your agent to check the current source and compare it with the post.',
    )
  if (
    /\b(sources?|links?|urls?|where (is|did) (this|that) (from|come)|citations?|references?)\b/iu.test(
      q,
    )
  )
    return reply(
      [],
      links.length ? 'Sources attached to this post' : 'This post has no source links.',
      links,
    )
  const dateQuestion =
    /\b(when|dates?|deadline|deadlines|due|how many days|what time|d-day|countdown|schedule|cutoff)\b/iu.test(
      q,
    )
  if (dateQuestion) {
    const candidates = [...dates.filter((d) => !d.done), ...findDates(p)]
    const seen = new Set()
    const results = []
    const tokens = words(q)
    for (const d of candidates) {
      const key = d.day + ' ' + (d.clock || '')
      if (seen.has(key)) continue
      seen.add(key)
      const match = tokens.filter((w) =>
        (d.title + ' ' + (d.excerpt || '')).toLowerCase().includes(w),
      ).length
      results.push({
        match,
        part: {
          label: (d.suggestion ? 'From this post' : 'Tracked date') + ' · ' + countdown(d.day, today),
          text:
            d.title +
            ' · ' +
            d.day +
            (d.clock ? ' ' + d.clock : '') +
            ' ' +
            profile.timeZone +
            (d.excerpt ? '\n' + d.excerpt : ''),
        },
      })
    }
    if (results.length)
      return reply(
        results
          .sort((a, b) => b.match - a.match)
          .slice(0, 3)
          .map((r) => r.part),
      )
  }
  if (/\b(projects?|tasks?|to.do|next steps?|what should i do next)\b/iu.test(q) && projects.length) {
    return reply(
      projects.slice(0, 3).map((proj) => ({
        label: proj.title + ' · ' + proj.completed + '/' + proj.total + ' complete',
        text: proj.next.length
          ? proj.next.join('\n')
          : proj.total
            ? 'All listed tasks are complete.'
            : 'No tasks added yet.',
        project: proj.id,
      })),
      '',
      [],
    )
  }
  if (/\b(selected|this (card|slide)|explain this part)\b/iu.test(q) && slide)
    return reply(rows.filter((r) => r.card === slide))
  if (
    /\b(summarize|summary|summarise|overview|tl;?dr|recap|key (points?|takeaways?)|what is this about|main idea|in brief)\b/iu.test(
      q,
    )
  ) {
    if (!rows.length)
      return reply([], 'Add notes or a transcript so Orbit can answer from this material.')
    const items = rows.slice(0, 3)
    return reply(items.map((r) => ({ ...r, text: clip(r.text, 310) })))
  }
  if (github.length && issueNumbers.length && !refs.length)
    return reply(
      [],
      'That issue number isn’t among this post’s GitHub links. Ask your agent to check the source before relying on it.',
      [],
    )
  const tokens = words(q)
  const last = /\b(it|those|them|that|why|also|about|same|and|then)\b/iu.test(q) ? words(previous) : []
  const intent = groups.filter((g) => g.test(q))
  const ranked = rows
    .map((r, i) => {
      const raw = (r.label.replace(/^Card \d+ · /, '') + ' ' + r.text).toLocaleLowerCase()
      const vocabulary = new Set(words(raw))
      const match = (t) => (vocabulary.has(t) ? 1 : t.length > 2 && raw.includes(t) ? 0.7 : 0)
      const score =
        tokens.reduce((n, t) => n + match(t) * (/^\d/.test(t) ? 6 : 2), 0) +
        intent.reduce((n, g) => n + (g.test(raw) ? 2 : 0), 0) +
        last.reduce((n, t) => n + 0.35 * match(t), 0) +
        (r.card === slide ? 0.65 : 0)
      return { r, score, i }
    })
    .sort((a, b) => b.score - a.score || a.i - b.i)
  const best = ranked[0]?.score || 0
  if (
    github.length &&
    /\b(?:unresolved|result|results|risk|remaining|verified|prove[nd]?|improvement|uncertain|confidence|evidence|gain)\b/iu.test(
      q,
    )
  ) {
    const caveat = rows.find((r) =>
      /\b(?:not known|not yet|unknown|no (?:measured |trained.model )?(?:gain|evidence)|not (?:verified|proven|established|confirmed)|unproven|unverified|uncertain|remains? unclear|unresolved)\b/iu.test(
        r.label + ' ' + r.text,
      ),
    )
    const mentions = caveat
      ? [...(caveat.text + ' ' + caveat.label).matchAll(/#(\d+)/g)].map((m) => m[1])
      : []
    if (
      caveat &&
      (!issueNumbers.length || !mentions.length || issueNumbers.some((n) => mentions.includes(n)))
    )
      return reply([...new Set([...(best >= 1 ? [ranked[0].r] : []), caveat])])
  }
  if (best < 1)
    return reply(
      [],
      rows.length
        ? 'I couldn’t find that in the saved text. Ask your agent for a deeper look.'
        : 'This item has no saved text. Add notes or ask your agent to check a linked source.',
    )
  return reply(
    ranked
      .filter((x) => x.score >= Math.max(1, best * 0.56))
      .slice(0, 2)
      .map((x) => x.r),
  )
}
