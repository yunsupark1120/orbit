// Only the owner route receives this capability. All content comes from tagged
// releases of Orbit. Never accept a repository, URL or patch from the browser.
const upstream = 'yunsupark1120/orbit'
const stable = /^(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})\.(0|[1-9]\d{0,7})$/
const oid = /^[0-9a-f]{40}$/
const stop = (message) => {
  throw Object.assign(new Error(message), { status: 409 })
}
const newer = (a, b) => {
  const parts = b.split('.').map(Number)
  const delta = a.split('.').map((n, i) => Number(n) - parts[i])
  return delta.find(Boolean) > 0
}
const same = (a, b) => a?.sha === b?.sha && a?.mode === b?.mode && a?.type === b?.type
function index(tree) {
  if (tree?.truncated !== false || !Array.isArray(tree.tree) || !oid.test(tree.sha))
    stop('Incomplete repository listing. Review this release manually.')
  const files = new Map()
  for (const f of tree.tree) {
    if (f.type === 'tree') continue
    if (!oid.test(f.sha) || typeof f.path !== 'string' || files.has(f.path))
      stop('Invalid file list. Check the repository.')
    files.set(f.path, f)
  }
  return files
}
export function compareTrees(base, release, copy) {
  const old = index(base),
    next = index(release),
    local = index(copy)
  const changes = [],
    blocked = []
  for (const path of new Set([...old.keys(), ...next.keys()])) {
    const before = old.get(path),
      after = next.get(path),
      current = local.get(path)
    if (same(before, after)) continue
    // The installer owns bindings and schema. Never replace local deployment
    // configuration, workflow definitions, database migrations or file modes.
    if (
      /^(?:wrangler(?:\.|$)|drizzle\/|cloudflare\/store\.js$|\.github\/workflows\/|\.env$|\.dev\.vars$)/.test(
        path,
      ) ||
      !/^[\w./-]+$/.test(path) ||
      path.split('/').some((p) => !p || p === '.' || p === '..') ||
      [before, after].some((f) => f && (f.type !== 'blob' || f.mode !== '100644'))
    ) {
      blocked.push(path)
      continue
    }
    if (same(current, after)) continue
    if (
      !same(current, before) ||
      [...local.keys()].some((p) => p.startsWith(path + '/') || path.startsWith(p + '/'))
    ) {
      blocked.push(path)
      continue
    }
    changes.push({ path, after })
  }
  return { changes, blocked }
}

const mutation = `mutation UpdateOrbit($input:CreateCommitOnBranchInput!){
 createCommitOnBranch(input:$input){commit{oid}}
}`
export async function updateOrbit(env, installed, approval = null, request = fetch) {
  const repo = env.ORBIT_UPDATE_REPO?.trim()
  const token = env.ORBIT_UPDATE_TOKEN?.trim()
  const branch = env.ORBIT_UPDATE_BRANCH?.trim() || 'main'
  if (!repo || !token) return { state: 'setup' }
  if (
    !/^[\w-]+\/[\w.-]+$/.test(repo) ||
    /\/(\.|\.\.)$/.test(repo) ||
    repo.toLowerCase() === upstream ||
    !/^[-\w.]+(?:\/[-\w.]+)*$/.test(branch) ||
    branch.includes('..')
  )
    stop('Check ORBIT_UPDATE_REPO and ORBIT_UPDATE_BRANCH. Select your own repository.')
  if (!stable.test(installed)) return { state: 'development' }
  const call = async (path, input) => {
    let response
    try {
      response = await request('https://api.github.com/' + path, {
        method: input ? 'POST' : 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
        headers: {
          'User-Agent': 'Orbit-Release-Updater',
          Accept: 'application/vnd.github+json',
          Authorization: 'Bearer ' + token,
          ...(input ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(input ? { body: JSON.stringify(input) } : {}),
      })
    } catch {
      stop(
        input
          ? 'Update status unknown. Check again before retrying.'
          : 'GitHub is unavailable. Try again shortly.',
      )
    }
    if (!response.ok)
      stop(
        response.status === 429 || response.headers.get('x-ratelimit-remaining') === '0'
          ? 'GitHub rate limit reached. Try later.'
          : 'Check the GitHub token, repository, branch and release tags.',
      )
    const value = await response.json().catch(() => null)
    if (!value || value.errors?.length)
      stop(
        'GitHub did not confirm the update. Check the branch, write permission and protection rules, then refresh.',
      )
    return value
  }
  const latest = await call('repos/' + upstream + '/releases/latest')
  const tag = latest.tag_name
  if (
    latest.draft !== false ||
    latest.prerelease !== false ||
    typeof tag !== 'string' ||
    !tag.startsWith('v') ||
    !stable.test(tag.slice(1))
  )
    stop('GitHub did not return a stable Orbit release.')
  const version = tag.slice(1)
  const info = { version, installed, repo, branch }
  const tree = (project, ref) => call('repos/' + project + '/git/trees/' + ref + '?recursive=1')
  const branchRef = await call(
    'repos/' + repo + '/git/ref/heads/' + branch.split('/').map(encodeURIComponent).join('/'),
  )
  const head = branchRef.object?.sha
  if (!oid.test(head) || branchRef.object.type !== 'commit')
    stop('Cannot identify the current branch revision.')
  if (!newer(version, installed)) return { ...info, state: 'current' }
  const [base, release, copy] = await Promise.all([
    tree(upstream, 'v' + installed),
    tree(upstream, tag),
    tree(repo, head),
  ])
  const proposal = { repo, branch, head, base: base.sha, release: release.sha, version }
  const { changes, blocked } = compareTrees(base, release, copy)
  const local = index(copy),
    target = index(release),
    original = index(base)
  for (const path of [
    'package.json',
    'package-lock.json',
    'common/releases.json',
    'wrangler.jsonc',
    'cloudflare/index.js',
  ]) {
    if (!local.has(path) || !target.has(path) || !original.has(path)) blocked.push(path)
  }
  const manifest = target.get('package.json')
  if (!manifest || same(manifest, original.get('package.json'))) blocked.push('package.json')
  if (blocked.length) return { ...info, state: 'review', files: [...new Set(blocked)] }
  if (!changes.length) return { ...info, state: 'building', commit: head }
  if (
    same(local.get('package.json'), manifest) ||
    changes.filter((c) => c.after).length > 36 ||
    changes.reduce((n, c) => n + (c.after?.size ?? 0), 0) > 3000000
  )
    return { ...info, state: 'manual' }
  if (!approval) return { ...info, state: 'ready', count: changes.length, proposal }
  if (Object.keys(proposal).some((k) => approval[k] !== proposal[k]))
    stop('The release or your branch changed. Refresh to review the new update.')
  const additions = [],
    deletions = []
  for (const { path, after } of changes) {
    if (!after) {
      deletions.push({ path })
      continue
    }
    const blob = await call('repos/' + upstream + '/git/blobs/' + after.sha)
    if (
      blob.sha !== after.sha ||
      blob.encoding !== 'base64' ||
      typeof blob.content !== 'string' ||
      blob.size !== after.size
    )
      stop('GitHub returned an incomplete file. No changes sent.')
    const contents = blob.content.replace(/\s/g, '')
    if (path === 'package.json' && JSON.parse(atob(contents)).version !== version)
      stop('Release version mismatch.')
    additions.push({ path, contents })
  }
  // GitHub rejects this entire commit if anyone pushed after the comparison.
  const result = await call('graphql', {
    query: mutation,
    variables: {
      input: {
        branch: { repositoryNameWithOwner: repo, branchName: branch },
        expectedHeadOid: head,
        message: { headline: 'Update Orbit to ' + tag },
        fileChanges: { additions, deletions },
      },
    },
  })
  const commit = result.data?.createCommitOnBranch?.commit?.oid
  if (!oid.test(commit)) stop('Update status unknown. Refresh to check your branch.')
  return { ...info, state: 'building', commit }
}
