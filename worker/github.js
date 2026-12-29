// The adapter sends fixed read-only queries to GitHub. No repository files or issue bodies are requested.
import { repository, MAX_FOLLOWED, byRecent, itemKey, attention } from '../common/work.js'
const endpoint = 'https://api.github.com/graphql'
const itemFields = `
 number title state updatedAt
 author { login }
 assignees(first:10) { nodes { login } }
 labels(first:12) { nodes { name } }
`
const issueFields = `${itemFields} stateReason`
const prFields = `${itemFields} isDraft reviewDecision mergeable headRefName
 reviewRequests(first:15) {nodes{requestedReviewer{... on User {login}}}}
 commits(last:1){nodes{commit{statusCheckRollup{state}}}}
`
const order = 'orderBy:{field:UPDATED_AT,direction:DESC}'
const mainFields = `
  nameWithOwner isArchived
  defaultBranchRef{name target{...on Commit{oid committedDate messageHeadline statusCheckRollup{state}}}}
  refs(refPrefix:"refs/heads/",first:100){pageInfo{hasNextPage endCursor} nodes{name target{...on Commit{oid committedDate messageHeadline}}}}
  open:issues(states:OPEN){totalCount}
  issues(first:5,${order}){nodes{${issueFields}}}
  assigned:issues(first:4,states:OPEN,filterBy:{assignee:$login},${order}){totalCount nodes{${issueFields}}}
  pulls:pullRequests(first:32,states:OPEN,${order}){totalCount nodes{${prFields}}}
  finished:pullRequests(first:3,states:[MERGED,CLOSED],${order}){nodes{${prFields}}}
`
const subject = (value, max) =>
  Array.from(
    String(value || '')
      .replace(/[\u0000-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
    .slice(0, max)
    .join('')
const limit = async (send, query, variables) => {
  const options = {
    method: 'POST',
    headers: {
      'user-agent': 'Orbit-personal-projects',
      'content-type': 'application/json',
      accept: 'application/vnd.github+json',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(12500),
    body: JSON.stringify({ query, variables }),
  }
  // Retry a transient gateway/network interruption once within the same
  // deadline. Authentication and rate-limit failures always return promptly.
  let res
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      res = await send(endpoint, options)
      if (![502, 503, 504].includes(res.status) || attempt > 0) break
      await res.body?.cancel()
    } catch (e) {
      if (attempt > 0 || options.signal.aborted) throw e
    }
    await new Promise((done) => setTimeout(done, 300))
  }
  if (res.status === 429 || res.headers?.get('x-ratelimit-remaining') === '0') throw Error('limited')
  if (res.status === 401 || res.status === 403) throw Error('access')
  if (!res.ok) throw Error('unavailable')
  const body = await res.json()
  if (body.errors?.some((e) => e.type === 'RATE_LIMITED')) throw Error('limited')
  return body
}
export async function gitViewer(send = fetch) {
  const { data } = await limit(send, 'query OrbitAccount{viewer{login}}', {})
  if (!data?.viewer?.login) throw Error('access')
  return data.viewer.login
}
function issue(raw, login, kind) {
  const match = (user) => user?.login?.toLowerCase() === login.toLowerCase()
  const title = subject(raw.title, 165)
  const row = { kind, number: raw.number, title, updated: Date.parse(raw.updatedAt), state: raw.state }
  if (match(raw.author)) row.mine = true
  if (raw.assignees?.nodes.some(match)) row.assigned = true
  if (raw.labels?.nodes.some((x) => /^(blocked|blocked by|on hold|needs input)$/i.test(x?.name)))
    row.blocked = true
  if (kind === 'issue' && raw.stateReason) row.reason = raw.stateReason
  if (kind === 'pr') {
    if (raw.isDraft) row.draft = true
    if (raw.reviewDecision) row.review = raw.reviewDecision
    if (raw.mergeable === 'CONFLICTING') row.conflicts = true
    if (raw.mergeable === 'MERGEABLE') row.mergeable = true
    if (raw.reviewRequests?.nodes.some((x) => match(x.requestedReviewer))) row.reviewRequested = true
    const status = raw.commits?.nodes?.[0]?.commit?.statusCheckRollup?.state
    if (status) row.check = status
    if (raw.headRefName) row.branch = subject(raw.headRefName, 96)
  }
  return row
}
function commit(branch, main) {
  const ref = branch.target
  const item = {
    kind: 'commit',
    branch: subject(branch.name, 96),
    sha: ref.oid,
    title: subject(ref.messageHeadline, 160),
    updated: Date.parse(ref.committedDate),
    main: branch.name === main,
  }
  if (ref.statusCheckRollup?.state) item.check = ref.statusCheckRollup.state
  return item
}
export function summary(raw, login, following) {
  const def = raw.defaultBranchRef
  const allBranches = [def, ...(raw.refs?.nodes || [])].filter((b) => b?.target?.oid)
  const heads = [
    ...new Map(allBranches.reverse().map((b) => [b.target.oid, commit(b, def?.name)])).values(),
  ].sort(byRecent)
  const other = heads.find((c) => !c.main)
  const main = heads.find((c) => c.main)
  const rows = [main, other].filter(Boolean)
  const seen = new Set(rows.map(itemKey))
  const add = (raw, kind) => {
    if (!raw?.number || seen.has('n' + raw.number)) return
    const item = issue(raw, login, kind)
    rows.push(item)
    seen.add(itemKey(item))
  }
  const missing = []
  following.forEach((n, i) => {
    const entry = raw['watch' + i]
    if (entry?.number === n) add(entry, entry.__typename === 'PullRequest' ? 'pr' : 'issue')
    else missing.push(n)
  })
  for (const r of [...(raw.issues?.nodes || []), ...(raw.assigned?.nodes || [])]) add(r, 'issue')
  for (const r of [...(raw.pulls?.nodes || []), ...(raw.finished?.nodes || [])]) add(r, 'pr')
  const priority = (r) =>
    following.includes(r.number) || r.kind === 'commit'
      ? 3
      : attention(r)
        ? 2
        : r.assigned && r.state === 'OPEN'
          ? 1
          : 0
  const recent = rows.sort(byRecent)
  // Retain the most recent conversation even if many older issues are assigned.
  const pinned = new Set(recent.slice(0, 3))
  const rank = (r) => priority(r) || (pinned.has(r) ? 1.5 : 0)
  const picked = recent.sort((a, b) => rank(b) - rank(a)).slice(0, 14)
  const data = {
    repo: raw.nameWithOwner,
    archived: !!raw.isArchived,
    issues: raw.open.totalCount,
    prs: raw.pulls.totalCount,
    assigned: raw.assigned.totalCount,
    defaultBranch: subject(def?.name, 96),
    moreBranches: !!raw.refs?.pageInfo?.hasNextPage,
    missing,
    items: picked,
  }
  const size = () => new TextEncoder().encode(JSON.stringify(data)).length
  // The encrypted transport allows a bounded envelope. Preserve followed items and branch heads first.
  while (size() > 8100 && picked.length > MAX_FOLLOWED + 2) picked.pop()
  if (size() > 8100)
    for (const item of picked) {
      item.title = subject(item.title, 84)
      if (item.branch) item.branch = subject(item.branch, 52)
    }
  if (size() > 8300) throw Error('unavailable')
  picked.sort(byRecent)
  return data
}
export async function readGitHub(repo, following, login, send = fetch) {
  const valid = repository(repo)
  if (
    !valid ||
    !Array.isArray(following) ||
    following.length > MAX_FOLLOWED ||
    following.some((n) => !Number.isSafeInteger(n) || n < 1 || n > 2147483647)
  )
    throw Error('invalid')
  const [owner, name] = valid.split('/')
  const watch = following
    .map(
      (n, i) =>
        `watch${i}:issueOrPullRequest(number:${n}){__typename ...on Issue{${issueFields}} ...on PullRequest{${prFields}}}`,
    )
    .join('\n')
  const query = `query OrbitProject($owner:String!,$name:String!,$login:String!){viewer{login} repository(owner:$owner,name:$name){${mainFields} ${watch}}}`
  const { data, errors } = await limit(send, query, { owner, name, login })
  if (
    !data?.repository ||
    data.viewer?.login !== login ||
    data.repository.nameWithOwner.toLowerCase() !== valid.toLowerCase()
  )
    throw Error('access')
  if (errors?.some((e) => !(e.type === 'NOT_FOUND' && /^watch\d+$/.test(e.path?.[1]))))
    throw Error('unavailable')
  const raw = data.repository
  if (!raw.open || !raw.pulls || !raw.assigned || !raw.issues) throw Error('unavailable')
  // GitHub returns branch refs by name. Look beyond the first page so an
  // active agent branch near the end of the alphabet isn't hidden by old refs.
  for (let i = 1; i < 4 && raw.refs?.pageInfo?.hasNextPage && raw.refs.pageInfo.endCursor; i++) {
    const query = `query OrbitHeads($owner:String!,$name:String!,$cursor:String!){
   viewer{login} repository(owner:$owner,name:$name){
    refs(refPrefix:"refs/heads/",first:100,after:$cursor){pageInfo{hasNextPage endCursor} nodes{name target{...on Commit{oid committedDate messageHeadline}}}}
   }
  }`
    const page = await limit(send, query, { owner, name, cursor: raw.refs.pageInfo.endCursor })
    const refs = page.data?.repository?.refs
    if (page.errors?.length || page.data?.viewer?.login !== login || !refs?.nodes)
      throw Error('unavailable')
    raw.refs.nodes.push(...refs.nodes)
    raw.refs.pageInfo = refs.pageInfo
  }
  return summary(raw, login, following)
}

// Only requested from Connect GitHub. Return names for the private picker,
// omitting archived and disabled repositories without opening their contents.
export async function recentRepositories(send = fetch) {
  const query = `query OrbitRecent{viewer{repositories(first:25,ownerAffiliations:[OWNER,COLLABORATOR,ORGANIZATION_MEMBER],orderBy:{field:PUSHED_AT,direction:DESC}){nodes{nameWithOwner isArchived isDisabled}}}}`
  const { data, errors } = await limit(send, query, {})
  const nodes = data?.viewer?.repositories?.nodes
  if (errors?.length || !Array.isArray(nodes)) throw Error('access')
  return nodes
    .filter(
      (r) => r && !r.isArchived && !r.isDisabled && repository(r.nameWithOwner) === r.nameWithOwner,
    )
    .map((r) => r.nameWithOwner)
    .slice(0, 25)
}
