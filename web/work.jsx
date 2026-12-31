import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  Github,
  RefreshCw,
  ArrowUpRight,
  ChevronRight,
  GitPullRequest,
  GitCommitHorizontal,
  CircleDot,
  Check,
  Copy,
  Link2Off,
  ListPlus,
  Star,
  MessageSquareText,
  CheckCheck,
} from 'lucide-react'
import {
  useOrbit,
  Modal,
  IconButton,
  ErrorLine,
  copy,
  relative,
  classes,
  useBusy,
  ProjectIcon,
  MiniPost,
  api,
} from './shared.jsx'
import {
  itemKey,
  workTime,
  itemState,
  itemName,
  attention,
  sortWork,
  projectSignal,
  githubItemURL,
  repoURL,
  repository,
  workSyncAge,
  agentBrief,
  MAX_FOLLOWED,
  relatedPosts,
} from '../common/work.js'
import { profile } from '../common/profile.js'

const WorkContext = createContext(null)
const useWork = () => useContext(WorkContext)
const hint = {
  limited: 'GitHub is limiting requests. Try again later.',
  access: 'Check that the repository name is correct and your GitHub connection can read it.',
  changed: 'The project changed during this check. Refresh again.',
  invalid: 'Check the repository name.',
  unavailable: 'GitHub didn’t respond. Try refreshing again.',
}
const stamp = (t) =>
  new Date(t).toLocaleString('en-US', {
    timeZone: profile.timeZone,
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }) +
  ' ' +
  profile.timeZone
const at = (map, id) => (map && Object.hasOwn(map, id) ? map[id] : null)
const path = '/api/work'

export function WorkProvider({ children }) {
  const { projects, work, githubEnabled, page, update, mutate, notify } = useOrbit()
  const [status, setStatus] = useState(''),
    [error, setError] = useState('')
  const [dialog, show] = useState(null)
  const lock = useRef(false)
  const list = sortWork(
    projects.filter((p) => !p.archived),
    work,
  )
  const tracked = list.filter((row) => row.track)
  const refresh = async ({ automatic = false, projectId, repo, title, browse } = {}) => {
    if (lock.current) throw Error('A GitHub check is already running.')
    lock.current = true
    setError('')
    setStatus(browse ? 'Finding repositories…' : repo ? 'Connecting…' : 'Checking GitHub…')
    try {
      const start = await mutate(path, {
        data: browse
          ? { action: 'browse' }
          : repo
            ? { action: 'connect', repo, projectId, title }
            : { action: 'sync', projectId, automatic },
      })
      const r = start
      if (r.error) throw Error(r.error)
      if (r.work) update(r)
      if (!r.done || r.expired)
        throw Error('GitHub check timed out. Your last saved updates are still here. Try again.')
      const failed = Object.values(r.results || {}).filter((v) => v !== 'ok')
      if (failed.length)
        throw Error(
          r.total === 1
            ? hint[failed[0]] || hint.unavailable
            : failed.length +
                ' of ' +
                r.total +
                ' projects couldn’t refresh. Check the marked projects.',
        )
      if (!automatic && !repo && !browse)
        notify(r.total ? 'GitHub checked just now' : 'No active repositories to check')
      return r
    } catch (e) {
      if (e.status === 409) {
        const fresh = await api(path, { data: { action: 'read' } }).catch(() => null)
        if (fresh) update(fresh)
      }
      if (!repo && !browse) setError(e.message)
      throw e
    } finally {
      lock.current = false
      setStatus('')
    }
  }
  const change = async (data) => {
    try {
      const r = await mutate(path, { data })
      update(r)
      return r
    } catch (e) {
      if (e.status === 409) {
        const fresh = await api(path, { data: { action: 'read' } }).catch(() => null)
        if (fresh) update(fresh)
      }
      throw e
    }
  }
  const latest = useRef()
  latest.current = () => {
    if (
      !document.hidden &&
      githubEnabled &&
      !lock.current &&
      tracked.some(({ track: t }) => Date.now() - t.checked >= workSyncAge)
    ) {
      refresh({ automatic: true }).catch(() => {})
    }
  }
  useEffect(() => {
    // Entering Orbit or reopening Projects can start a check. No refresh timer.
    const enter = () => latest.current()
    enter()
    document.addEventListener('visibilitychange', enter)
    window.addEventListener('pageshow', enter)
    return () => {
      document.removeEventListener('visibilitychange', enter)
      window.removeEventListener('pageshow', enter)
    }
  }, [githubEnabled, page === 'projects' || page === 'project'])
  const close = () => show(null)
  return (
    <WorkContext.Provider value={{ status, error, refresh, change, list, tracked, show }}>
      {children}
      {dialog?.type === 'connect' && <ConnectDialog initial={dialog.id} close={close} />}
      {dialog?.type === 'brief' && <BriefDialog text={dialog.text} close={close} />}
      {dialog?.type === 'disconnect' && <DisconnectDialog track={dialog.track} close={close} />}
    </WorkContext.Provider>
  )
}

function ConnectDialog({ initial, close }) {
  const { projects, work, go, notify } = useOrbit()
  const { refresh, status } = useWork()
  const [repo, setRepo] = useState(''),
    [title, setTitle] = useState(''),
    [project, setProject] = useState(initial || '')
  const { run, busy, error } = useBusy()
  const [options, choose] = useState(null)
  const connected = new Set(Object.values(work?.tracking || {}).map((t) => t.repo.toLowerCase()))
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  const candidates = projects.filter((p) => !p.archived && !at(work?.tracking, p.id))
  const valid = repository(repo)
  return (
    <Modal title="Connect GitHub" onClose={close}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            const r = await refresh({
              repo: repo.trim(),
              title: title.trim() || undefined,
              projectId: project || undefined,
            })
            const id = Object.keys(r.results)[0]
            notify('Connected ' + r.work.tracking[id].repo)
            if (mounted.current) {
              close()
              go('project/' + id)
            }
          })
        }}
      >
        <p className="hint">
          Orbit checks branches, issues and pull requests when you return. It only reads GitHub and
          keeps your tasks separate.
        </p>
        {options === null ? (
          <button
            type="button"
            className="button"
            disabled={busy || !!status}
            onClick={() =>
              run(async () => {
                const r = await refresh({ browse: true })
                choose(r.choices.filter((name) => !connected.has(name.toLowerCase())))
              })
            }
          >
            <Github size={17} />
            {busy && status === 'Finding repositories…' ? status : 'Choose from GitHub'}
          </button>
        ) : (
          <div className="repo-options" aria-label="Recent repositories">
            {options.length ? (
              options.map((name) => (
                <button
                  type="button"
                  key={name}
                  onClick={() => {
                    setRepo(name)
                    choose(null)
                  }}
                >
                  <Github size={16} />
                  <span>{name}</span>
                  <ChevronRight size={16} />
                </button>
              ))
            ) : (
              <p className="hint">No other recent repositories found. Paste a repository link below.</p>
            )}
          </div>
        )}
        <label>
          Repository
          <input
            data-autofocus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoCapitalize="none"
            required
            maxLength={190}
            placeholder="owner/repository or a GitHub URL"
            value={repo}
            onChange={(e) => setRepo(e.target.value)}
          />
        </label>
        {repo.trim() && !valid && (
          <p className="hint">Use a repository link, such as https://github.com/owner/repo.</p>
        )}
        {!!candidates.length && (
          <label>
            Orbit project
            <select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">Create a new project</option>
              {candidates.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {!project && (
          <label>
            Project name · optional
            <input
              maxLength={74}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={valid.split('/')[1] || 'Use repository name'}
            />
          </label>
        )}
        <ErrorLine text={error} />
        <div className="form-foot">
          <button type="button" className="text-button neutral" onClick={close}>
            {busy ? 'Close' : 'Cancel'}
          </button>
          <button className="button primary" disabled={!valid || busy || !!status}>
            {busy && status === 'Connecting…' ? status : 'Connect'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function DisconnectDialog({ track, close }) {
  const { change } = useWork()
  const { notify } = useOrbit()
  const { busy, run, error } = useBusy()
  return (
    <Modal title="Disconnect GitHub?" onClose={close}>
      <div className="form">
        <p className="hint">
          Remove the saved GitHub activity and followed items for {track.repo}. Your tasks, linked posts
          and agent handoffs will stay. GitHub won’t change.
        </p>
        <ErrorLine text={error} />
        <div className="form-foot">
          <button className="button" onClick={close}>
            Cancel
          </button>
          <button
            className="button danger"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await change({
                  action: 'disconnect',
                  projectId: track.projectId,
                  revision: track.revision,
                })
                notify('GitHub disconnected')
                close()
              })
            }
          >
            Disconnect
          </button>
        </div>
      </div>
    </Modal>
  )
}
function BriefDialog({ text, close }) {
  const { notify } = useOrbit()
  const { run, error, busy } = useBusy()
  return (
    <Modal title="Agent brief" onClose={close}>
      <div className="form">
        <p className="hint">
          Paste this into a trusted agent to pick up this work. Review private project details before
          sharing.
        </p>
        <textarea
          aria-label="Agent brief text"
          readOnly
          rows={12}
          value={text}
          onFocus={(e) => e.target.select()}
        />
        <ErrorLine text={error} />
        <div className="form-foot">
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await copy(text)
                notify('Agent brief copied')
                close()
              })
            }
          >
            <Copy size={17} />
            Copy prompt
          </button>
        </div>
      </div>
    </Modal>
  )
}
function Refresh({ projectId }) {
  const { status, refresh } = useWork()
  return (
    <IconButton
      label={projectId ? 'Refresh repository' : 'Refresh GitHub projects'}
      disabled={!!status}
      onClick={() => refresh({ projectId }).catch(() => {})}
    >
      <RefreshCw size={18} className={status ? 'work-spinning' : ''} />
    </IconButton>
  )
}
function Status({ track, compact = false }) {
  const { status, error, tracked } = useWork()
  const oldest = track?.observed || Math.min(...tracked.map((r) => r.track.observed))
  const failures = tracked.some((r) => r.track.failure)
  const age = Number.isFinite(oldest) ? relative(oldest) : ''
  const elapsed = age === 'Just now' ? 'just now' : /^\d+[mhd]$/.test(age) ? age + ' ago' : age
  const warning = track?.failure
    ? hint[track.failure]
    : error || (!track && failures ? 'Some projects have older readings.' : '')
  return (
    <div className="work-status" role="status" aria-live="polite">
      {status || (
        <>
          {warning && <span className="work-warning">{warning} </span>}
          {Number.isFinite(oldest) && (
            <span title={stamp(oldest)}>
              {track?.failure ? 'Last verified' : !track && failures ? 'Oldest check' : 'Checked'}{' '}
              {compact ? elapsed : stamp(oldest)}
            </span>
          )}
        </>
      )}
    </div>
  )
}
export function ProjectTools() {
  const { githubEnabled } = useOrbit()
  const { tracked, status, show } = useWork()
  if (!githubEnabled && !tracked.length) return null
  return (
    <div className="work-toolbar">
      <div>
        {tracked.length ? (
          <>
            <strong>
              <Github size={16} />
              {tracked.length} {tracked.length === 1 ? 'repository' : 'repositories'}
            </strong>
            <Status />
          </>
        ) : (
          <span className="hint">Track issues and pull requests automatically.</span>
        )}
      </div>
      <div>
        {!!tracked.length && <Refresh />}
        <button
          className="button small"
          onClick={() => show({ type: 'connect' })}
          disabled={!!status || !githubEnabled}
        >
          <Github size={16} />
          Connect GitHub
        </button>
      </div>
    </div>
  )
}

export function WorkModule() {
  const { list, tracked, show, status } = useWork()
  const { githubEnabled } = useOrbit()
  const updates = list.filter((r) => r.track || (r.handoff && !r.handoff.resolved))
  return (
    <section className="dash-block work-digest">
      <div className="dash-section-head">
        <h2>
          <a href="#projects">Project updates</a>
        </h2>
        <div>
          {!!tracked.length && <Refresh />}
          <a href="#projects">See all</a>
        </div>
      </div>
      {updates.slice(0, 3).map(({ p, title, label, needs, at, unseen, track, item, additional }) => (
        <a key={p.id} href={'#project/' + p.id} className="digest-item">
          <span className="digest-label">
            <strong>{p.title}</strong>
            {needs ? (
              <b className="work-tag warn">
                {label}
                {additional ? ' +' + additional : ''}
              </b>
            ) : unseen ? (
              <b className="work-tag">New</b>
            ) : at ? (
              <time>{relative(at)}</time>
            ) : null}
          </span>
          <span className="digest-title">
            {track?.failure && 'Last saved · '}
            {item && item.kind !== 'commit' && itemName(item) + ' · '}
            {item?.changedAt > track?.seen && item.change !== label && item.change + ' · '}
            {title || 'No recent activity'}
          </span>
        </a>
      ))}
      {!updates.length && (
        <>
          <p className="hint">See pull requests, active branches and decisions agents need from you.</p>
          {githubEnabled ? (
            <button
              disabled={!!status}
              className="text-button"
              onClick={() => show({ type: 'connect' })}
            >
              <Github size={16} />
              Connect GitHub
            </button>
          ) : (
            <a className="text-button" href="#projects">
              View projects
            </a>
          )}
        </>
      )}
      {!!tracked.length && <Status compact />}
    </section>
  )
}

export function ProjectCard({ row, children }) {
  const { p, track, title, label, needs, unseen, at, item, additional } = row
  const data = track?.snapshot
  return (
    <a className="project-card tracked-card" href={'#project/' + p.id}>
      <div className="project-card-head">
        <ProjectIcon project={p} />
        <h2>{p.title}</h2>
        <ChevronRight size={19} />
      </div>
      <div className="project-fact">
        {title && (
          <>
            <span className="work-meta">
              {needs ? (
                <b className="work-tag warn">
                  {label}
                  {additional ? ' +' + additional : ''}
                </b>
              ) : (
                <>
                  <span>{label}</span>
                  {!!unseen && <b className="work-tag">New</b>}
                </>
              )}
              {needs && item && <span>{itemName(item)}</span>}
              {item?.changedAt > track?.seen && item.change !== label && <span>{item.change}</span>}
              {!!at && <time>{relative(at)}</time>}
            </span>
            <span className="project-fact-title">{title}</span>
          </>
        )}
        {data && (
          <span className="work-totals">
            <span>
              {data.prs} open {data.prs === 1 ? 'PR' : 'PRs'}
            </span>
            <span>
              {data.issues} open {data.issues === 1 ? 'issue' : 'issues'}
            </span>
            {!!data.assigned && <span>{data.assigned} assigned to you</span>}
          </span>
        )}
        {!!p.tasks.length && (
          <span className="hint">
            {p.tasks.filter((t) => t.done).length}/{p.tasks.length} personal tasks
          </span>
        )}
        {p.archived ? (
          <span className="work-status">Tracking paused</span>
        ) : track?.failure ? (
          <span className="work-warning">Refresh failed · Showing last saved activity</span>
        ) : null}
      </div>
      {children}
    </a>
  )
}

function Handoff({ h, archived }) {
  const { change } = useWork()
  const { busy, run, error } = useBusy()
  if (!h) return null
  return (
    <section className={classes('project-handoff', h.resolved && 'handled')}>
      <div className="work-meta">
        <MessageSquareText size={17} />
        <strong>{h.agent}</strong>
        {h.resolved ? (
          <b className="work-tag">Handled</b>
        ) : h.needsOwner ? (
          <b className="work-tag warn">Needs you</b>
        ) : null}
        <time title={stamp(h.created)}>{relative(h.created)}</time>
      </div>
      <p>{h.summary}</p>
      {!h.resolved && <strong>{h.next}</strong>}
      <div className="work-actions">
        {h.source && (
          <a href={h.source} target="_blank" rel="noreferrer" className="text-button">
            Evidence <ArrowUpRight size={15} />
          </a>
        )}
        {!archived && (
          <button
            className="text-button"
            disabled={busy}
            onClick={() =>
              run(() =>
                change({ action: 'resolve', projectId: h.projectId, id: h.id, resolved: !h.resolved }),
              )
            }
          >
            {h.resolved ? (
              'Reopen'
            ) : (
              <>
                <Check size={16} />
                Mark handled
              </>
            )}
          </button>
        )}
      </div>
      <ErrorLine text={error} />
    </section>
  )
}
const itemIcon = { pr: GitPullRequest, issue: CircleDot, commit: GitCommitHorizontal }
function Activity({ item: i, track, open }) {
  const Icon = itemIcon[i.kind],
    follow = track.following.includes(i.number)
  return (
    <button className="repo-activity" onClick={open}>
      <Icon size={17} />
      <span>
        <span className="work-meta">
          {follow && <Star size={14} fill="currentColor" aria-label="Following" />}
          <strong>{itemName(i)}</strong>
          {i.kind !== 'commit' && <span>{itemState(i)}</span>}
          {workTime(i) > track.seen && <b className="work-tag">New</b>}
          <time title={stamp(workTime(i))}>{relative(workTime(i))}</time>
        </span>
        <span className="activity-title">{i.title}</span>
        {attention(i) ? (
          <b className="work-tag warn">{attention(i)}</b>
        ) : i.changedAt > track.seen && i.change !== itemState(i) ? (
          <b className="work-tag">{i.change}</b>
        ) : null}
      </span>
      <ChevronRight size={16} />
    </button>
  )
}
function ItemDialog({ p, item: i, track, brief, onFollow, close }) {
  const { saveWidget, widgets, notify } = useOrbit()
  const { status } = useWork()
  const { run, busy, error } = useBusy()
  const following = track.following.includes(i.number)
  const github = {
    projectId: p.id,
    repo: track.repo,
    kind: i.kind,
    ...(i.kind === 'commit' ? { sha: i.sha } : { number: i.number }),
  }
  const existing = widgets.checklist.value.find(
    (t) =>
      t.github?.projectId === p.id && t.github.repo === track.repo && itemKey(t.github) === itemKey(i),
  )
  const add = () =>
    run(async () => {
      const title = (p.title + ' · ' + itemName(i) + ' — ' + i.title).slice(0, 240)
      const list = existing
        ? widgets.checklist.value.map((t) => (t.id === existing.id ? { ...t, done: false } : t))
        : [{ id: crypto.randomUUID(), title, done: false, github }, ...widgets.checklist.value]
      await saveWidget('checklist', list, widgets.checklist.version)
      notify('Added to Focus list')
      close()
    })
  return (
    <Modal title={i.kind === 'commit' ? 'Commit' : itemName(i)} onClose={close}>
      <div className="form item-detail">
        <div>
          <span className="work-meta">
            {itemState(i)} · {stamp(i.updated)}
          </span>
          <h2>{i.title}</h2>
          {i.branch && <p className="hint">Branch · {i.branch}</p>}
          {i.check && <p className="hint">Checks · {i.check.toLowerCase()}</p>}
          {i.review && <p className="hint">Review · {i.review.replaceAll('_', ' ').toLowerCase()}</p>}
          {i.assigned && <p className="hint">Assigned to you</p>}
          {attention(i) && <strong className="work-warning">{attention(i)}</strong>}
        </div>
        <a
          className="button primary"
          href={githubItemURL(track.repo, i)}
          target="_blank"
          rel="noreferrer"
        >
          <Github size={18} />
          Open on GitHub <ArrowUpRight size={16} />
        </a>
        <div className="item-actions">
          {!p.archived && i.kind !== 'commit' && (
            <button
              disabled={busy || !!status}
              onClick={() =>
                run(async () => {
                  await onFollow(i.number, !following)
                  close()
                })
              }
            >
              <Star size={18} fill={following ? 'currentColor' : 'none'} />
              {following ? 'Unfollow in Orbit' : 'Follow in Orbit'}
            </button>
          )}
          {!p.archived && (
            <button disabled={busy || (!!existing && !existing.done)} onClick={add}>
              <ListPlus size={19} />
              {existing && !existing.done ? 'In Focus list' : 'Add to Focus list'}
            </button>
          )}
          <button
            onClick={() => {
              close()
              brief(i)
            }}
          >
            <Copy size={17} />
            Agent brief
          </button>
        </div>
        <ErrorLine text={error} />
      </div>
    </Modal>
  )
}

function Repository({ p, track, brief }) {
  const { status, change, refresh, show } = useWork()
  const { notify } = useOrbit()
  const { busy, run, error } = useBusy()
  const [expanded, toggle] = useState(false),
    [item, select] = useState(null),
    [input, setInput] = useState('')
  const { repo, revision, snapshot: data, following, observed } = track
  const { unseen } = projectSignal(track)
  const submit = (action, params) => change({ action, revision, projectId: p.id, ...params })
  async function follow(number, follow) {
    await submit('follow', { number, follow })
    if (follow && !data.items.some((i) => i.number === number)) {
      const r = await refresh({ projectId: p.id })
      if (r.work.tracking[p.id]?.snapshot.missing.includes(number)) {
        notify('Couldn’t find #' + number + '. Check the number or unfollow it.', true)
        return
      }
    }
    notify(follow ? 'Following #' + number + ' in Orbit' : 'Unfollowed #' + number)
  }
  const ranked = data.items.slice().sort((a, b) => {
    const rank = (i) =>
      attention(i) ? 3 : following.includes(i.number) ? 2 : workTime(i) > track.seen ? 1 : 0
    return rank(b) - rank(a) || workTime(b) - workTime(a)
  })
  const missing = following.filter((n) => !data.items.some((i) => i.number === n))
  return (
    <section className="repo-block">
      <div className="repo-head">
        <div>
          <a href={repoURL(repo)} target="_blank" rel="noreferrer">
            <Github size={17} />
            <strong>{repo}</strong>
            <ArrowUpRight size={14} />
          </a>
          {p.archived ? <span className="work-status">Tracking paused</span> : <Status track={track} />}
        </div>
        {!p.archived && <Refresh projectId={p.id} />}
      </div>
      <div className="work-totals">
        <a href={repoURL(repo) + '/pulls'} target="_blank" rel="noreferrer">
          {data.prs} open {data.prs === 1 ? 'PR' : 'PRs'}
        </a>
        <a href={repoURL(repo) + '/issues'} target="_blank" rel="noreferrer">
          {data.issues} open {data.issues === 1 ? 'issue' : 'issues'}
        </a>
        {!!data.assigned && (
          <a
            href={repoURL(repo) + '/issues?q=is%3Aissue+is%3Aopen+assignee%3A%40me'}
            target="_blank"
            rel="noreferrer"
          >
            {data.assigned} assigned to you
          </a>
        )}
      </div>
      {data.archived && <p className="hint">Archived on GitHub</p>}
      {data.moreBranches && (
        <p className="hint">Branch activity covers the default branch and the first 400 branches.</p>
      )}
      {ranked.length ? (
        (expanded ? ranked : ranked.slice(0, 3)).map((i) => (
          <Activity key={itemKey(i)} item={i} track={track} open={() => select(i)} />
        ))
      ) : (
        <p className="hint">No activity to show yet.</p>
      )}
      {ranked.length > 3 && (
        <button
          className="text-button expand-work"
          aria-expanded={expanded}
          onClick={() => toggle(!expanded)}
        >
          {expanded ? 'Show less' : 'See all ' + ranked.length + ' updates'}
        </button>
      )}
      {missing.map((n) => (
        <div className="work-toolbar" key={n}>
          <span className="work-warning">#{n} unavailable</span>
          <button className="text-button" disabled={busy} onClick={() => run(() => follow(n, false))}>
            Unfollow
          </button>
        </div>
      ))}
      {!p.archived && (
        <div className="work-actions">
          <button className="button small" onClick={() => brief()}>
            <Copy size={16} />
            Agent brief
          </button>
          {!!unseen && (
            <button
              className="text-button"
              disabled={busy || !!status}
              onClick={() => run(() => submit('seen', { observed }))}
            >
              <CheckCheck size={16} />
              Mark reviewed
            </button>
          )}
        </div>
      )}
      <ErrorLine text={error} />
      <details className="repo-settings">
        <summary>Follow an issue or manage GitHub</summary>
        <p className="hint">
          Orbit checks when you open it or return after 10 minutes. Follow up to {MAX_FOLLOWED} issues
          or pull requests by number to keep them here after they close. Only Orbit sees your choices.
        </p>
        {!p.archived && (
          <form
            className="task-form"
            onSubmit={(e) => {
              e.preventDefault()
              run(async () => {
                const n = Number(input.replace(/^#/, ''))
                if (!Number.isSafeInteger(n) || n < 1 || n > 2147483647)
                  throw Error('Enter a valid issue or pull request number.')
                if (following.includes(n)) throw Error('Already following #' + n)
                await follow(n, true)
                setInput('')
              })
            }}
          >
            <input
              aria-label="Issue or pull request number"
              placeholder="Issue or PR number"
              inputMode="numeric"
              value={input}
              maxLength={11}
              onChange={(e) => setInput(e.target.value)}
            />
            <button className="button small" disabled={busy || !!status || !input.trim()}>
              Follow
            </button>
          </form>
        )}
        <button
          className="text-button neutral"
          disabled={busy || !!status}
          onClick={() => show({ type: 'disconnect', track })}
        >
          <Link2Off size={15} />
          Disconnect GitHub
        </button>
      </details>
      {item && (
        <ItemDialog
          p={p}
          item={item}
          track={track}
          close={() => select(null)}
          onFollow={follow}
          brief={brief}
        />
      )}
    </section>
  )
}

export function ProjectWork({ p }) {
  const { work, githubEnabled, dates } = useOrbit()
  const { show, status } = useWork()
  const track = at(work?.tracking, p.id),
    h = at(work?.handoffs, p.id)
  const brief = (item) =>
    show({
      type: 'brief',
      text: agentBrief(
        p,
        track,
        h,
        item,
        dates.find((d) => d.projectId === p.id && !d.done),
      ),
    })
  return (
    <>
      <Handoff h={h} archived={p.archived} />
      {track ? (
        <Repository p={p} track={track} brief={brief} />
      ) : (
        !p.archived && (
          <div className="work-actions project-options">
            {githubEnabled && (
              <button
                className="button small"
                disabled={!!status}
                onClick={() => show({ type: 'connect', id: p.id })}
              >
                <Github size={16} />
                Connect GitHub
              </button>
            )}
            <button className="text-button" onClick={() => brief()}>
              <Copy size={16} />
              Agent brief
            </button>
          </div>
        )
      )}
    </>
  )
}
export function ProjectSources({ p }) {
  const { posts, work } = useOrbit()
  const [expanded, set] = useState(false)
  const matches = relatedPosts(posts, at(work?.tracking, p.id)?.repo).filter(
    (post) => !p.links.includes(post.id),
  )
  if (!matches.length) return null
  return (
    <section className="attached">
      <div className="side-title">
        <h2>Posts mentioning this repo</h2>
      </div>
      {(expanded ? matches : matches.slice(0, 3)).map((post) => (
        <MiniPost key={post.id} post={post} />
      ))}
      {matches.length > 3 && (
        <button className="text-button" onClick={() => set(!expanded)}>
          {expanded ? 'Show less' : 'View all ' + matches.length + ' posts'}
        </button>
      )}
    </section>
  )
}
