import { JobModule } from './jobs.jsx'
import { UpdateNotice } from './updates.jsx'
import { AgentPanel } from './panels.jsx'
import { Welcome } from './agents.jsx'
import { profile } from '../common/profile.js'
import { WorkModule } from './work.jsx'
import React from 'react'
import {
  CalendarDays,
  Inbox,
  Search,
  Plus,
  Github,
  MessagesSquare,
  CircleDot,
  GitPullRequest,
  ChevronRight,
  LibraryBig,
  ListChecks,
  Bookmark,
  FolderOpen,
  Clapperboard,
  Sunrise,
  FilePlus2,
  FolderPlus,
  CalendarPlus,
  PanelsTopLeft,
  Pin,
  Gauge,
} from 'lucide-react'
import { Pinned, QuickNote, FocusList, FocusTimer } from './widgets.jsx'
import { UsageSummary } from './usage.jsx'
import { ShortTiles } from './feed.jsx'
import { pinsOf } from '../common/layout.js'
import {
  useOrbit,
  classes,
  Avatar,
  IconButton,
  ProjectIcon,
  ProjectBar,
  progress,
  tasksDone,
  backdrop,
  useBusy,
  ErrorLine,
  Modal,
  relative,
} from './shared.jsx'
import { DateGroup, shortDate } from './dates.jsx'
import { MaterialRow, AskButton } from './library.jsx'
import { githubRefs } from '../common/context.js'

export function QuickAdd() {
  const { modal } = useOrbit()
  return (
    <Modal title="Add to Orbit" onClose={() => modal(null)}>
      <div className="form">
        <div className="settings-rows quick-add">
          {[
            ['material', 'Material', 'Save a link, image, document or note', LibraryBig],
            ['date', 'D-day', 'Track a deadline or special date', CalendarPlus],
            ['project', 'Project', 'Organize tasks and related materials', FolderPlus],
            ['compose', 'Post', 'Publish a note, brief or short to your feed', FilePlus2],
          ].map(([type, title, body, Icon]) => (
            <button key={type} onClick={() => modal({ type })}>
              <Icon />
              <span>
                {title}
                <small>{body}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      </div>
    </Modal>
  )
}

function LatestBrief({ brief: p, today }) {
  const { openPost, modal } = useOrbit()
  if (!p)
    return (
      <section className="dash-brief is-empty">
        <img src="/covers/dawn.svg" alt="" />
        <h2>{profile.briefingName}</h2>
        <button className="button" onClick={() => modal({ type: 'guide', brief: true })}>
          Briefing instructions
        </button>
      </section>
    )
  return (
    <section className="dash-brief">
      <img src={backdrop(p) || '/covers/dawn.svg'} alt="" fetchPriority="high" />
      <div className="dash-brief-byline">
        <Avatar author={p.author} />
        <span>
          {p.author} · {shortDate(p.date, today)}
        </span>
        <a href="#briefings">All briefs</a>
      </div>
      <button className="brief-preview" onClick={() => openPost(p)}>
        <h2>{p.title}</h2>
        <p>{p.summary || p.cards[0]?.text || p.body}</p>
      </button>
      <div className="brief-controls">
        <button onClick={() => openPost(p)} className="button small">
          Read brief
        </button>
        <AskButton post={p} />
      </div>
    </section>
  )
}

function ProjectRow({ project: p }) {
  const { saveProject, notify } = useOrbit()
  const { run, busy, error } = useBusy()
  const next = p.tasks.find((t) => !t.done)
  return (
    <div className="work-line">
      <a className="work-top" href={'#project/' + p.id}>
        <ProjectIcon project={p} />
        <span className="work-label">
          <strong>{p.title}</strong>
          <small>
            {p.tasks.length ? tasksDone(p) + '/' + p.tasks.length + ' tasks · ' : ''}
            {p.links.length} linked
          </small>
        </span>
        {!!p.tasks.length && (
          <span className="work-meter">
            <strong>{progress(p)}%</strong>
            <ProjectBar project={p} />
          </span>
        )}
      </a>
      {next ? (
        <label className="work-next">
          <input
            type="checkbox"
            checked={false}
            disabled={busy}
            onChange={() =>
              run(async () => {
                await saveProject({
                  ...p,
                  tasks: p.tasks.map((t) => (t.id === next.id ? { ...t, done: true } : t)),
                })
                notify('Task completed')
              })
            }
          />
          <span>{next.title}</span>
        </label>
      ) : (
        <a className="work-next" href={'#project/' + p.id}>
          <ListChecks size={16} />
          {p.tasks.length ? 'All tasks complete' : 'Add the first task'}
        </a>
      )}
      <ErrorLine text={error} />
    </div>
  )
}
function DashboardProjects({ items }) {
  const { modal } = useOrbit()
  return (
    <section className="dash-block dash-work">
      <div className="dash-section-head">
        <h2>
          <a href="#projects">Projects</a>
        </h2>
        <div>
          <a className="text-button" href="#projects">
            View all
          </a>
          <IconButton
            className="mini-add"
            label="Add project"
            onClick={() => modal({ type: 'project' })}
          >
            <Plus size={18} />
          </IconButton>
        </div>
      </div>
      {items.slice(0, 3).map((p) => (
        <ProjectRow key={p.id} project={p} />
      ))}
      {!items.length && (
        <button className="date-empty" onClick={() => modal({ type: 'project' })}>
          <FolderOpen size={20} />
          Create a project
        </button>
      )}
    </section>
  )
}
function Repositories({ items }) {
  const { openPost } = useOrbit()
  return (
    <section className="dash-block dash-github">
      <div className="dash-section-head">
        <h2>
          <Github size={21} />
          GitHub
        </h2>
        <a className="text-button" href="#library/github">
          All mentions
        </a>
      </div>
      {!items.length && (
        <a className="date-empty" href="#library">
          <Github size={20} />
          Save an issue or pull request in Library
        </a>
      )}
      {items.slice(0, 3).map(({ post: p, refs }) => (
        <div className="github-line" key={p.id}>
          <div className="github-refs">
            {refs.slice(0, 3).map((ref) => (
              <a
                key={ref.id}
                href={ref.url}
                title={ref.repo + ' #' + ref.number}
                target="_blank"
                rel="noopener noreferrer"
              >
                {ref.kind === 'PR' ? <GitPullRequest size={14} /> : <CircleDot size={14} />}
                <span>{ref.name}</span> #{ref.number}
              </a>
            ))}
          </div>
          <div className="github-action">
            <button onClick={() => openPost(p, true)}>{p.title}</button>
            <AskButton post={p} compact />
          </div>
        </div>
      ))}
    </section>
  )
}
export function Conversations({ limit = 0 }) {
  const { threads = [], posts, modal } = useOrbit()
  const rows = threads
    .map((thread) => ({ ...thread, post: posts.find((p) => p.id === thread.postId) }))
    .filter((r) => r.post)
  return (
    <section className={classes('dash-block', 'dash-threads', !limit && 'all-threads')}>
      <div className="dash-section-head">
        {limit ? <h2>Conversations</h2> : <h1>Conversations</h1>}
        {limit && rows.length > limit ? (
          <a className="text-button" href="#conversations">
            View all
          </a>
        ) : null}
      </div>
      {rows.slice(0, limit || undefined).map(({ post: p, updated, prompt, answered, shared, id }) => (
        <button key={id} className="thread-row" onClick={() => modal({ type: 'ask', post: p })}>
          <MessagesSquare size={19} />
          <span>
            <strong>{prompt}</strong>
            <small>
              {answered ? 'Reply received' : shared ? 'Awaiting agent' : p.title} · {relative(updated)}
            </small>
          </span>
        </button>
      ))}
      {!rows.length && (
        <a className="date-empty" href="#library">
          <MessagesSquare size={21} />
          Choose a post to ask about
        </a>
      )}
    </section>
  )
}
function Materials({ items }) {
  const { modal } = useOrbit()
  return (
    <section className="dash-block dash-resources">
      <div className="dash-section-head">
        <h2>Recent materials</h2>
        <div>
          <a href="#library" className="text-button">
            Library
          </a>
          <IconButton
            label="Add material"
            className="mini-add"
            onClick={() => modal({ type: 'material' })}
          >
            <Plus size={18} />
          </IconButton>
        </div>
      </div>
      {items.slice(0, 4).map((p) => (
        <MaterialRow key={p.id} post={p} dense />
      ))}
      {!items.length && (
        <button className="date-empty" onClick={() => modal({ type: 'material' })}>
          <LibraryBig size={20} />
          Save your first material
        </button>
      )}
    </section>
  )
}
function Shortcuts() {
  return (
    <section className="dash-block dash-links">
      <div className="dash-section-head">
        <h2>Shortcuts</h2>
      </div>
      <div className="shortcut-grid">
        {[
          ['library/pinned', 'Pinned', Pin],
          ['saved', 'Saved', Bookmark],
          ['briefings', 'Daily briefs', Sunrise],
          ['usage', 'Usage', Gauge],
          ['dates', 'D-day', CalendarDays],
          ['conversations', 'Chats', MessagesSquare],
        ].map(([href, label, Icon]) => (
          <a key={href} href={'#' + href}>
            <Icon size={17} />
            {label}
          </a>
        ))}
      </div>
    </section>
  )
}
export function DashboardModules({ feed = false }) {
  const { posts, projects, now, modal, shorts, widgets, panels } = useOrbit()
  const activePanels = panels.filter((p) => !p.hidden)
  const order = widgets.layout.value[feed ? 'feed' : 'dashboard']
  const visible = posts.filter((p) => !p.archived)
  const today = now.slice(0, 10)
  const work = projects.filter((p) => !p.archived)
  const brief = visible
    .filter((p) => p.kind === 'briefing')
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)[0]
  const seen = new Set()
  const github = order.includes('github')
    ? visible
        .map((post) => ({
          post,
          refs: githubRefs(post).filter((r) => {
            if (seen.has(r.id)) return false
            seen.add(r.id)
            return true
          }),
        }))
        .filter((row) => row.refs.length)
    : []
  const modules = {
    jobs: <JobModule />,
    panels: activePanels.length > 0 && activePanels.map((p) => <AgentPanel key={p.id} panel={p} />),
    brief: <LatestBrief brief={brief} today={today} />,
    days: <DateGroup dashboard />,
    pins: pinsOf(visible).length > 0 && <Pinned />,
    usage: <UsageSummary />,
    projects: <DashboardProjects items={work} />,
    work: <WorkModule />,
    materials: (
      <Materials items={visible.filter((p) => p.id !== brief?.id || !order.includes('brief'))} />
    ),
    github: <Repositories items={github} />,
    threads: <Conversations limit={3} />,
    checklist: <FocusList />,
    scratch: <QuickNote />,
    timer: <FocusTimer />,
    shorts: (
      <section className="dash-block dash-shorts">
        <div className="dash-section-head">
          <h2>
            <Clapperboard size={19} />
            Shorts
          </h2>
          <a href="#shorts" className="text-button">
            View all
          </a>
        </div>
        {shorts.length ? (
          <ShortTiles compact posts={shorts.slice(0, 3)} />
        ) : (
          <a className="date-empty" href="#shorts">
            Create a short
          </a>
        )}
      </section>
    ),
    links: <Shortcuts />,
  }
  const shown = order.filter((key) => modules[key])
  if (!shown.length && feed) return null
  return (
    <div
      className={classes('dash-grid', feed && 'feed-modules')}
      aria-label={feed ? 'Feed modules' : 'Dashboard modules'}
    >
      {shown.map((key) => (
        <React.Fragment key={key}>{modules[key]}</React.Fragment>
      ))}
      {!shown.length && (
        <button className="date-empty empty-grid" onClick={() => modal({ type: 'customize' })}>
          <PanelsTopLeft size={20} />
          Pin your first module
        </button>
      )}
    </div>
  )
}
export function Dashboard() {
  const { posts, projects, now, modal, discussionCounts, cursor, panels } = useOrbit()
  const visible = posts.filter((p) => !p.archived)
  const unread = visible.filter((p) => !p.library && !p.viewed).length
  const saved = visible.filter((p) => p.saved).length
  const room = discussionCounts?.room || 0,
    replies = discussionCounts?.comments || 0
  const workCount = projects
    .filter((p) => !p.archived)
    .reduce((n, p) => n + p.tasks.filter((t) => !t.done).length, 0)
  const today = now.slice(0, 10)
  return (
    <>
      <div className="dash-heading">
        <h1>Dashboard</h1>
        <div>
          <button className="search-box" onClick={() => modal({ type: 'search' })}>
            <Search size={18} />
            Search<kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
          </button>
          <button
            className="button small customize-action"
            onClick={() => modal({ type: 'customize' })}
          >
            <PanelsTopLeft size={16} />
            Customize
          </button>
          <button className="button primary small desktop-add" onClick={() => modal({ type: 'add' })}>
            <Plus size={17} />
            Add
          </button>
        </div>
      </div>
      <div className="dash-today">
        <CalendarDays size={16} />
        {shortDate(today, today)}
        <span>·</span>
        <a href="#library">
          {visible.length}
          {cursor ? '+' : ''} {visible.length === 1 && !cursor ? 'item' : 'items'} in Library
        </a>
      </div>
      <nav className="dash-jumps" aria-label="Quick access">
        {[
          ['feed/unread', 'Unread', unread, Inbox],
          ['projects/tasks', 'Open tasks', workCount, ListChecks],
          ['library/saved', 'Saved', saved, Bookmark],
          [
            room || !replies ? 'messages' : 'messages/comments',
            'Messages',
            room + replies,
            MessagesSquare,
          ],
        ].map(([url, label, count, Icon]) => (
          <a
            key={label}
            href={'#' + url}
            aria-label={
              count + ' ' + (label === 'Messages' ? 'unread messages and replies' : label.toLowerCase())
            }
          >
            <span>
              <Icon size={17} />
              <strong>{count > 999 ? '999+' : count}</strong>
            </span>
            {label}
          </a>
        ))}
      </nav>
      {!posts.length && !projects.length && !cursor && !panels.length && <Welcome />}
      <UpdateNotice />
      <DashboardModules />
    </>
  )
}
