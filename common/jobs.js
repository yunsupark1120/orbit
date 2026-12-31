// Keep a complete report separate from incremental notes. Read original
// sources in place. Group totals never turn into invented applications.
export const stages = {
  action: 'Your step',
  applied: 'Applied',
  interview: 'Interview',
  hold: 'On hold',
  offer: 'Offer',
  closed: 'Closed',
}
export const primaryStages = ['action', 'applied', 'interview', 'hold']
export const instructions = `Post a complete snapshot to Orbit as a note with topic "Job search" and a title beginning "Job application tracker" followed by the date. Keep company, role and location names consistent from one report to the next. In the body, put each heading on its own line. Use Your step, Applied, Interview, On hold, Offer or Closed. Include all current applications, even unchanged ones. Under each heading use one line per role, for example:
- Example Studio | Software intern | Remote | Send an availability window | 2027-01-15 | https://example.org/jobs
The last two columns are an optional exact follow-up date in YYYY-MM-DD format and an optional public HTTPS job listing. Leave a missing field blank. Keep estimates in the text. Use separate sections for Found, not applied, Watching, Next deadline, Follow-ups and What changed. Give a number in parentheses when only a total is known. Keep incomplete updates in a separate note titled "Job tracker update". Do not invent status, disclose credentials, contact employers or submit applications. Use a stable requestId and check the receipt.`

const sectionTypes = [
  [
    'action',
    /^(?:your step|your action|needs? (?:your )?action|waiting (?:on|for) (?:you|your step)|to apply|지원 준비|직접 할 일)$/i,
  ],
  [
    'interview',
    /^(?:in testing(?:\s*\/\s*interview)?|testing(?:\s*\/\s*interview)?|interviews?|interviewing|면접|전형 중)$/i,
  ],
  [
    'applied',
    /^(?:applied|submitted(?:,? waiting (?:to hear back|for (?:a )?(?:reply|response)))?|awaiting (?:a )?(?:reply|response)|지원 완료|결과 대기)$/i,
  ],
  ['hold', /^(?:on hold|paused|보류)$/i],
  ['offer', /^(?:offers?|제안|합격)$/i],
  ['closed', /^(?:closed|종료)$/i],
  ['found', /^(?:(?:new,? )?found,? not applied(?:\s*:\s*[^:]+)?|leads?|openings?|공고)$/i],
  ['watch', /^(?:watch(?:ing|list)|new on watch|관심 공고)$/i],
  ['rejected', /^(?:rejected|거절|불합격)$/i],
  ['dropped', /^(?:dropped|withdrawn|지원 철회)$/i],
  ['changes', /^(?:what changed(?: since (?:the )?last update)?|changes|변경 사항)$/i],
  ['dates', /^(?:next deadline|deadlines?|마감일?)$/i],
  ['follow', /^(?:follow[- ]?ups?|후속 일정)$/i],
]
const tidy = (s) =>
  (s || '')
    .trim()
    .replace(/^#{1,5}\s*/, '')
    .replace(/\*\*|__/g, '')
    .trim()
function heading(line) {
  const text = tidy(line)
  if (!text || /^[-•*]\s/.test(text)) return null
  const match = text.match(/^(.*?)(?::\s+(.*)|:)?$/)
  const name = match[1].replace(/\s*\(\d+\)\s*$/, '').trim()
  const plain = name.replace(/\s*\([^()]+\)\s*$/, '').trim()
  const key = sectionTypes.find(([, test]) => test.test(plain))?.[0]
  if (!key) return null
  const count = match[1].match(/\((\d{1,5})\)\s*$/)
  return { key, name, count: count ? Number(count[1]) : null, lines: match[2] ? [match[2]] : [] }
}
export function isJobPost(p) {
  return (
    p &&
    !p.archived &&
    !p.library &&
    ['note', 'briefing'].includes(p.kind) &&
    /^(?:job(?: application)? tracker|application tracker|취업 트래커|지원 현황)(?:$|[\s:·–—-])/i.test(
      tidy(p.title),
    )
  )
}
export function dayString(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return ''
  const d = new Date(value + 'T00:00:00Z')
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === value ? value : ''
}
export function listingURL(raw) {
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}
export function identity({ company, role, location }) {
  return JSON.stringify(
    [company, role, location].map((v) =>
      (v || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase(),
    ),
  )
}
function entry(line, stage) {
  let company = '',
    role = '',
    location = '',
    details = '',
    next = '',
    due = '',
    url = ''
  const parts = line.split('|').map((t) => t.trim())
  if (parts.length >= 3) {
    ;[company, role, location, next = '', due = '', url = ''] = parts
    const copy = parts.slice(6)
    if (due && !dayString(due)) copy.unshift(due)
    if (url && !listingURL(url)) copy.push(url)
    details = copy.join(' · ')
    due = dayString(due)
    url = listingURL(url)
  } else {
    // The first sentence identifies the role. Keep commas in role names.
    // Summaries covering multiple organizations stay together as source text.
    const head = line.match(/^(.+?)(?:\.\s+|\.$|$)([\s\S]*)$/)
    const fields = head[1].split(/,\s+/)
    if (fields.length < 3 || head[1].includes(';')) return null
    company = fields.shift()
    location = fields.pop()
    role = fields.join(', ')
    const split = head[2].split(/\bNext:\s*/i)
    details = split.shift().trim()
    next = split.join(' ').trim()
  }
  if (!company || !role || company.length > 100 || role.length > 200 || location.length > 100)
    return null
  const row = { company, role, location, stage, next, details, due, url }
  return { ...row, key: identity(row) }
}
export function parseReport(post) {
  if (!isJobPost(post)) return null
  const sections = []
  let current
  for (const raw of (post.body || '').split(/\r?\n/)) {
    const line = tidy(raw)
    if (!line) continue
    const section = heading(line)
    if (section) {
      sections.push(section)
      current = section
    } else if (current) current.lines.push(line)
  }
  const jobs = [],
    seen = new Set(),
    groups = [],
    calendar = []
  for (const section of sections) {
    const { key, lines } = section
    const rest = []
    for (const line of lines) {
      const bullet = line.match(/^(?:[-•*]|\d+[.)])\s+(.+)$/)
      const text = bullet?.[1] || line
      const job = bullet && Object.hasOwn(stages, key) && entry(text, key)
      if (job && !seen.has(job.key)) {
        seen.add(job.key)
        jobs.push(job)
      } else if (text) rest.push(text)
    }
    if (key === 'dates' || key === 'follow') {
      if (rest.length)
        calendar.push({
          key,
          title: key === 'dates' ? 'Deadlines' : 'Follow-ups',
          text: rest.join('\n'),
        })
    } else if (rest.length || (!Object.hasOwn(stages, key) && section.count > 0)) {
      groups.push({ ...section, lines: rest })
    }
  }
  for (const card of post.cards || []) {
    const key = heading(card.title)?.key
    if ((key === 'dates' || key === 'follow') && card.text) {
      const index = calendar.findIndex((s) => s.key === key)
      const item = { key, title: key === 'dates' ? 'Deadlines' : 'Follow-ups', text: card.text }
      if (index < 0) calendar.push(item)
    }
  }
  // If a summary says there are more roles than it names, a compact
  // update should never displace a full board.
  const incomplete = sections.some(
    (s) =>
      Object.hasOwn(stages, s.key) &&
      s.count != null &&
      jobs.filter((j) => j.stage === s.key).length < s.count,
  )
  const complete =
    !!jobs.length &&
    !incomplete &&
    !/^(?:job(?: application)? tracker|application tracker)\s*(?:[·:-]\s*)?(?:update|delta|change|addendum)\b/i.test(
      post.title,
    ) &&
    (sections.filter((s) => Object.hasOwn(stages, s.key)).length >= 2 ||
      sections.some((s) => s.lines.some((line) => line.split('|').length >= 4)) ||
      /snapshot/i.test(post.title))
  return {
    post,
    jobs,
    groups,
    calendar,
    complete,
    changes: sections.find((s) => s.key === 'changes')?.lines.join(' ') || '',
  }
}
export function getReports(posts) {
  return posts
    .filter(isJobPost)
    .sort((a, b) => b.created - a.created || b.updated - a.updated || b.id.localeCompare(a.id))
    .map(parseReport)
}
export const adjustable = ['stage', 'next', 'due', 'url']
export function boardRows(report, edits = []) {
  const rows = new Map((report?.jobs || []).map((row) => [row.key, row]))
  for (const edit of edits) {
    const key = identity(edit)
    const original = rows.get(key)
    if (!original && !edit.manual) continue
    // A personal follow-up date should never freeze the status, listing
    // or next step from later reports.
    const changed =
      edit.manual || !edit.fields
        ? edit
        : Object.fromEntries(adjustable.filter((k) => edit.fields.includes(k)).map((k) => [k, edit[k]]))
    rows.set(key, { ...original, ...changed, key, original, changed: true, manual: edit.manual })
  }
  return [...rows.values()]
}
export function stageCounts(rows) {
  const totals = Object.fromEntries(Object.keys(stages).map((s) => [s, 0]))
  for (const item of rows) totals[item.stage]++
  return totals
}
