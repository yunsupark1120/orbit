// Pure selectors used for dashboard suggestions and for post-specific questions.
import { localClock, localDay } from './profile.js'
export { localClock, localDay }
const pad = (n) => String(n).padStart(2, '0')
export const distance = (day, today = localDay()) =>
  Math.round((Date.parse(day) - Date.parse(today)) / 86400000)
export function countdown(day, today = localDay()) {
  const n = distance(day, today)
  return n > 0 ? 'D-' + n : n < 0 ? 'D+' + -n : 'D-Day'
}
export function dateOrder(a, b) {
  return (
    Number(!!a.done) - Number(!!b.done) ||
    a.day.localeCompare(b.day) ||
    (a.clock || '23:59').localeCompare(b.clock || '23:59') ||
    a.title.localeCompare(b.title)
  )
}
export function githubRefs(p) {
  const refs = []
  for (const src of p.sources || []) {
    let url
    try {
      url = new URL(src)
    } catch {
      continue
    }
    if (url.origin !== 'https://github.com' || url.username || url.password) continue
    const m = url.pathname.match(/^\/([\w.-]+)\/([\w.-]+)\/(issues|pull)\/(\d+)\/?$/)
    if (!m) continue
    const comment = url.hash.match(/^#issuecomment-(\d+)$/)?.[1]
    const repo = m[1] + '/' + m[2]
    const id = repo.toLowerCase() + '#' + m[4]
    const link = url.origin + url.pathname + (comment ? '#issuecomment-' + comment : '')
    if (!refs.some((r) => r.url === link))
      refs.push({
        id,
        repo,
        name: m[2],
        kind: m[3] === 'pull' ? 'PR' : 'Issue',
        number: m[4],
        url: link,
        comment,
      })
  }
  return refs
}

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const calendar =
  /(?:(\d{4})[-./](\d{1,2})[-./](\d{1,2})\b|\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})\b(?:,?\s+(\d{4})\b)?)(?:[T,\s]*(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?:\s*([ap]m))?)?/giu
const marker =
  /\b(?:deadline|due|meeting|briefing|demo|submission|submit|launch|release date|review|cutoff|closes?|appointment|presentation|interview|conference|exam|deliver|workshop|registration|milestone)\b/iu

// Use only explicit calendar dates. Relative dates and dates with other time
// zones need confirmation by the owner. Nothing is written by this function.
export function findDates(post) {
  const results = []
  const anchor = post.date || localDay(post.created)
  const year = Number(anchor.slice(0, 4))
  const segments = [{ text: post.body }, { text: post.summary }, ...(post.cards || [])]
  if (post.kind !== 'briefing') segments.push({ text: post.title })
  for (const part of segments) {
    for (const raw of (part.text || '').split(/(?<=[.?!])\s+|\n+|;\s*/u)) {
      const sentence = raw.replace(/^\s*(?:at briefing time|in (?:this|the) briefing),?\s*/i, '').trim()
      if (
        /\b(?:nothing (?:was |is )?scheduled|no (?:scheduled |upcoming )?(?:deadlines?|meetings?|events?|plans?|appointments?)|cancelled|canceled|no longer due|not due|was due|expired|has passed|were due|was held)\b/iu.test(
          sentence,
        )
      )
        continue
      if (!marker.test(sentence + ' ' + (part.title || ''))) continue
      // A dated edition of a briefing or a review is often just attribution.
      if (
        /\b(?:from|according to|as of|in|covered by|mentioned in)\s+(?:the\s+)?(?:[A-Za-z]+\.?\s+\d{1,2}(?:,?\s+\d{4})?|\d{4}-\d\d-\d\d)\s+(?:daily |morning |evening )?(?:brief(?:ing)?|review)\b/i.test(
          sentence,
        )
      )
        continue
      if (
        /\b(?:UTC|GMT|PST|PDT|EST|EDT|CET|CEST|PT|ET|BST|IST|CST|CDT|MST|MDT)\b|(?:\d:\d\d)(?:Z\b|[+-]\d\d:?\d\d)/i.test(
          sentence,
        )
      )
        continue
      for (const m of sentence.matchAll(calendar)) {
        if (
          !m[7] &&
          !marker.test(
            (sentence + ' ' + (part.title || '')).replace(/\b(?:review|briefing)\b/gi, ''),
          ) &&
          !/\b(?:is on|on|scheduled for|will be|starts|at)\b/i.test(sentence.slice(0, m.index))
        )
          continue
        const month = +(m[2] || months.indexOf(m[4]?.slice(0, 3).toLowerCase()) + 1)
        const date = +(m[3] || m[5])
        const givenYear = m[1] || m[6]
        const y = +givenYear || (anchor.slice(5, 7) === '12' && month === 1 ? year + 1 : year)
        const day = y + '-' + pad(month) + '-' + pad(date)
        if (!Number.isFinite(Date.parse(day)) || new Date(day).toISOString().slice(0, 10) !== day)
          continue
        const hour = m[9] ? (+m[7] % 12) + (m[9].toLowerCase() === 'pm' ? 12 : 0) : Number(m[7])
        const clock = m[7] ? pad(hour) + ':' + m[8] : ''
        const prefix = sentence
          .slice(0, m.index)
          .trim()
          .replace(/^(the|a|an)\s+/i, '')
          .replace(/(?:\s+(?:is|on|by|at|for|will be|is on))?[\s,:–-]*$/iu, '')
          .replace(/ is due$/i, ' due')
          .trim()
        const project =
          post.topic?.match(/^GitHub\s*·\s*(.+)$/i)?.[1] ||
          (post.kind === 'briefing' && /^[A-Z][A-Z0-9_.-]{2,24}$/.test(part.title) ? part.title : '')
        const label =
          prefix.length > 2 &&
          prefix.length < 58 &&
          marker.test(prefix) &&
          !/\d{1,2}:\d{2}/.test(prefix)
            ? prefix
            : part.title || post.title || 'Deadline'
        const title = (
          project && !label.toLowerCase().includes(project.toLowerCase())
            ? project + ' · ' + label
            : label.charAt(0).toUpperCase() + label.slice(1)
        ).slice(0, 110)
        if (!results.some((r) => r.day === day && r.clock === clock && r.title === title))
          results.push({
            day,
            clock,
            title,
            postId: post.id,
            excerpt: sentence.slice(0, 260),
            suggestion: true,
          })
      }
    }
  }
  return results
}
export const dateKey = (d) => d.day + '@' + (d.clock || '')
export function suggestions(posts, dates, today = localDay(), hidden = []) {
  const keys = new Set([...dates.map(dateKey), ...hidden])
  return posts
    .filter((p) => !p.archived)
    .flatMap(findDates)
    .filter((d) => {
      const delta = distance(d.day, today)
      const key = dateKey(d)
      if (delta < 0 || delta > 120 || keys.has(key)) return false
      keys.add(key)
      return true
    })
    .sort(dateOrder)
}
