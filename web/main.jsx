import { InteractionProvider } from './interactions.jsx'
import { Jobs } from './jobs.jsx'
import { isJobPost } from '../common/jobs.js'
import { Messages, MessageLink } from './messages.jsx'
import { Updates } from './updates.jsx'
import { version } from '../package.json'
import { PostTaskDialog } from './inbox.jsx'
import { WorkProvider } from './work.jsx'
import React, { useState, useEffect, useCallback, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutDashboard,
  LibraryBig,
  Gauge,
  Rss,
  Clapperboard,
  Sunrise,
  FolderClosed,
  Bookmark,
  Plus,
  Search,
  Settings,
  LockKeyhole,
  Ellipsis,
  SquarePlus,
  MessageSquarePlus,
  CloudOff,
  CircleCheck,
  Tag,
  RefreshCw,
} from 'lucide-react'
import {
  Context,
  useOrbit,
  api,
  Brand,
  TopicMark,
  IconButton,
  classes,
  SectionHead,
  Empty,
  Avatar,
} from './shared.jsx'
import { NotificationProvider, NotificationBell, NotificationPage } from './notifications.jsx'
import { Storage } from './storage.jsx'
import { Agents, WorkspaceDialog, applyProfile } from './agents.jsx'
import { profile } from '../common/profile.js'
import { Watch, VideoTabs } from './Watch.jsx'
import { PlaySquare } from 'lucide-react'
import { Feed, Post, Reader, RailProjects, ShortShelf, Saved, Briefings, Shorts } from './feed.jsx'
import { Projects, ProjectPage, ProjectDialog, LinkDialog, AttachDialog } from './projects.jsx'
import {
  Composer,
  Reflection,
  TopicDialog,
  SettingsDialog,
  GuideDialog,
  SearchDialog,
} from './dialogs.jsx'
import { Viewer } from './viewer.jsx'
import { InstallDialog } from './install.jsx'
import { Dashboard, DashboardModules, QuickAdd, Conversations } from './dashboard.jsx'
import { CustomizeDialog, TimerProvider } from './widgets.jsx'
import { UsagePage, UsageRecord } from './usage.jsx'
import { AskDialog } from './chat.jsx'
import { Library, MaterialDialog } from './library.jsx'
import { DatesPage, DateDialog } from './dates.jsx'
import { localClock, dateOrder } from '../common/context.js'
import { receiveShare } from './receive.js'
const nav = [
  ['dashboard', 'Dashboard', LayoutDashboard],
  ['feed', 'Feed', Rss],
  ['watch', 'Watch', PlaySquare],
  ['shorts', 'Shorts', Clapperboard],
  ['briefings', 'Daily briefs', Sunrise],
  ['projects', 'Projects', FolderClosed],
  ['library', 'Library', LibraryBig],
  ['usage', 'Usage', Gauge],
  ['saved', 'Saved', Bookmark],
]
function useLocation() {
  const parse = () => location.hash.slice(1) || 'dashboard'
  const [route, setRoute] = useState(parse)
  useEffect(() => {
    const handle = () => {
      setRoute(parse())
      window.scrollTo(0, 0)
    }
    addEventListener('hashchange', handle)
    return () => removeEventListener('hashchange', handle)
  }, [])
  return route
}
function Nav({ mobile }) {
  const { page, go } = useOrbit()
  return (
    <nav className={mobile ? 'mobile-nav' : 'nav-list'} aria-label="Main">
      {nav
        .filter(
          ([path]) => !mobile || ['dashboard', 'feed', 'watch', 'projects', 'library'].includes(path),
        )
        .map(([path, label, I]) => {
          if (mobile && path === 'watch') label = 'Videos'
          const active =
            (mobile && path === 'watch' && page === 'shorts') ||
            path === page ||
            (path === 'dashboard' &&
              ['dates', 'conversations', 'ask', 'install', ...(mobile ? ['usage'] : [])].includes(
                page,
              )) ||
            (mobile && path === 'library' && page === 'saved') ||
            (mobile && path === 'feed' && page === 'briefings') ||
            (path === 'projects' && page === 'project') ||
            (path === 'feed' && ['topic', 'post', 'guide'].includes(page))
          return (
            <a
              key={path}
              aria-label={label}
              title={label}
              onClick={(e) => {
                e.preventDefault()
                go(path)
              }}
              href={'#' + path}
              className={active ? 'active' : ''}
              aria-current={active ? 'page' : undefined}
            >
              <I
                size={mobile ? 23 : 22}
                strokeWidth={active ? 2.25 : 1.85}
                fill={active && path === 'feed' ? 'currentColor' : 'none'}
              />
              <span>{mobile && path === 'dashboard' ? 'Home' : label}</span>
            </a>
          )
        })}
      {!mobile && <MessageLink />}
    </nav>
  )
}
function Sidebar() {
  const { topics, modal, settings, page, param, go } = useOrbit()
  const visible = [...new Set([...(settings.favorites || []), ...topics])].filter(
    (t) => t !== profile.briefingName,
  )
  return (
    <aside className="sidebar">
      <div className="orbit-brand-row">
        <Brand />
        <NotificationBell />
      </div>
      <div className="side-scroll">
        <button
          className="tablet-search"
          aria-label="Search Orbit"
          onClick={() => modal({ type: 'search' })}
        >
          <Search />
        </button>
        <Nav />
        <button className="button create primary" onClick={() => modal({ type: 'compose' })}>
          <Plus size={21} strokeWidth={2.1} />
          <span>New post</span>
        </button>
        <div className="topics">
          <div className="topic-title">
            <h3>My topics</h3>
            <IconButton label="Manage topics" onClick={() => modal({ type: 'topics' })}>
              <Plus size={18} />
            </IconButton>
          </div>
          {visible.slice(0, 6).map((topic) => (
            <button
              key={topic}
              className={classes('topic-link', page === 'topic' && topic === param && 'active')}
              onClick={() => go('topic/' + encodeURIComponent(topic))}
            >
              <TopicMark topic={topic} />
              <span>{topic}</span>
            </button>
          ))}
          {visible.length > 6 && (
            <button className="topic-link more-topics" onClick={() => modal({ type: 'topics' })}>
              <Ellipsis size={16} />
              All topics
            </button>
          )}
        </div>
      </div>
      <button
        className="account"
        aria-label="Settings and posting instructions"
        onClick={() => modal({ type: 'settings' })}
      >
        <Avatar author="You" />
        <div>
          <strong>{profile.displayName}</strong>
          <small>
            <LockKeyhole size={12} />
            Private
          </small>
        </div>
        <Settings size={20} />
      </button>
    </aside>
  )
}
function MobileHead() {
  const { modal, page, projects, param } = useOrbit()
  const isActiveProject = page === 'project' && projects.some((p) => p.id === param && !p.archived)
  const addAction =
    page === 'projects'
      ? ['New project', 'project']
      : isActiveProject
        ? ['Add task', 'task']
        : page === 'dashboard'
          ? ['Add to Orbit', 'add']
          : ['New post', 'compose']
  return (
    <header className="mobile-head">
      <Brand compact />
      <div>
        <MessageLink mobile />
        <NotificationBell />
        <IconButton label="Search" onClick={() => modal({ type: 'search' })}>
          <Search size={22} />
        </IconButton>
        <IconButton
          label={addAction[0]}
          onClick={() => {
            if (addAction[1] === 'task') {
              const input = document.getElementById('new-project-task')
              input?.focus()
              input?.scrollIntoView?.({ block: 'center' })
            } else modal({ type: addAction[1] })
          }}
        >
          <SquarePlus size={23} />
        </IconButton>
        <IconButton label="Settings" onClick={() => modal({ type: 'settings' })}>
          <Settings size={22} />
        </IconButton>
      </div>
    </header>
  )
}
function Rail() {
  const { modal, page, widgets } = useOrbit()
  const enabled = page === 'feed' ? widgets.layout.value.feed : []
  return (
    <aside className="right-rail">
      <button className="search-box" onClick={() => modal({ type: 'search' })}>
        <Search size={19} />
        <span>Search Orbit</span>
        <kbd>{/Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      {page !== 'shorts' && !enabled.includes('shorts') && <ShortShelf />}
      {!['projects', 'project'].includes(page) && !enabled.includes('projects') && <RailProjects />}
      <button className="posting-info" onClick={() => modal({ type: 'guide' })}>
        <MessageSquarePlus size={17} />
        Agent instructions
      </button>
    </aside>
  )
}
function Screens() {
  const { page, param, posts, modal, go } = useOrbit()
  const available = posts.filter((p) => !p.archived)
  if (['dashboard', 'install', 'customize'].includes(page)) return <Dashboard />
  if (page === 'notifications') return <NotificationPage settings={param === 'settings'} />
  if (page === 'messages') return <Messages />
  if (page === 'comments') return <Messages postId={param} />
  if (page === 'updates') return <Updates />
  if (page === 'jobs') return <Jobs />
  if (page === 'storage') return <Storage />
  if (page === 'usage' || (page === 'guide' && param === 'usage')) return <UsagePage />
  if (page === 'library' || page === 'capture') return <Library />
  if (page === 'dates') return <DatesPage />
  if (page === 'conversations') return <Conversations />
  if (page === 'ask') {
    const p = posts.find((p) => p.id === param)
    return p ? (
      <>
        <SectionHead name="Conversation" />
        <Post post={p} />
      </>
    ) : (
      <Empty title="Post unavailable" />
    )
  }
  if (page === 'projects') return <Projects />
  if (page === 'project') return <ProjectPage id={param} />
  if (page === 'briefings') return <Briefings />
  if (page === 'agents') return <Agents />
  if (page === 'watch') return <Watch />
  if (page === 'shorts')
    return (
      <>
        <VideoTabs />
        <Shorts />
      </>
    )
  if (page === 'saved') return <Saved />
  if (page === 'topic') {
    const results = available.filter((p) => p.topic === param)
    return (
      <>
        <SectionHead
          name={
            <>
              <TopicMark topic={param} />
              {param}
            </>
          }
        >
          <button className="button small" onClick={() => modal({ type: 'compose', topic: param })}>
            <Plus size={16} />
            New post
          </button>
        </SectionHead>
        {!results.length ? (
          <Empty title={'Nothing in ' + param + ' yet'} icon={Tag}>
            Add a post or ask your agent to post to this topic.
          </Empty>
        ) : (
          results.map((p) => <Post key={p.id} post={p} />)
        )}
      </>
    )
  }
  if (page === 'post') {
    const item = posts.find((p) => p.id === param)
    return (
      <>
        <SectionHead name="Post">
          <button className="button small" onClick={() => go('dashboard')}>
            Home
          </button>
        </SectionHead>
        {item ? (
          <Post post={item} />
        ) : (
          <Empty title="Post unavailable">Check the link or look in Saved.</Empty>
        )}
      </>
    )
  }
  return <Feed posts={available.filter((p) => !p.library)} modules={<DashboardModules feed />} />
}
function Dialogs({ active }) {
  const { posts, projects, closeModal } = useOrbit()
  if (!active) return null
  const post = active.post ? posts.find((p) => p.id === active.post.id) || active.post : null
  const project = active.project
    ? projects.find((p) => p.id === active.project.id) || active.project
    : null
  const Component = {
    search: SearchDialog,
    compose: Composer,
    reflect: Reflection,
    settings: SettingsDialog,
    topics: TopicDialog,
    guide: GuideDialog,
    reader: Reader,
    watch: Viewer,
    install: InstallDialog,
    customize: CustomizeDialog,
    usageRecord: UsageRecord,
    workspace: WorkspaceDialog,
    add: QuickAdd,
    date: DateDialog,
    material: MaterialDialog,
    ask: AskDialog,
    link: LinkDialog,
    postTask: PostTaskDialog,
    attach: AttachDialog,
    project: ProjectDialog,
  }[active.type]
  if (!Component) return null
  return (
    <Component
      {...active}
      key={active.type + ':' + (post?.id || '') + ':' + (active.brief ? 'briefing' : '')}
      post={post}
      project={project}
      onClose={closeModal}
    />
  )
}
function App() {
  const discussionDrafts = useRef(new Map())
  const [incoming] = useState(() => receiveShare(window))
  const pendingDraft = useRef(incoming)
  const [now, tick] = useState(() => localClock())
  const [draft, setDraft] = useState(null)
  useEffect(() => {
    if (!draft) return
    const warn = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [!!draft])
  useEffect(() => {
    const refresh = () => tick(localClock())
    const t = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(t)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  const route = useLocation(),
    [page, raw] = route.split('/')
  let param = ''
  try {
    param = decodeURIComponent(raw || '')
  } catch {}
  const [data, set] = useState(null),
    [error, setError] = useState(''),
    [active, modal] = useState(null),
    [commentsOpen, setCommentsOpen] = useState(false),
    [toast, note] = useState(null)
  const setDiscussionCounts = useCallback(
    (discussionCounts) => set((current) => (current ? { ...current, discussionCounts } : current)),
    [],
  )
  const state = useRef({ pending: 0, seq: 0, writes: 0 }),
    msg = useRef(null),
    refreshed = useRef(0)
  const notify = useCallback((message, failed = false) => {
    clearTimeout(msg.current)
    note({ message, failed })
    msg.current = setTimeout(() => note(null), failed ? 5000 : 2450)
  }, [])
  const load = useCallback(
    async (silent = false) => {
      const current = state.current,
        check = ++current.seq,
        write = current.writes
      if (!silent) setError('')
      let started = false
      try {
        const r = await api('/api/start', { data: {} })
        if (check !== current.seq) return
        applyProfile(r.profile)
        tick(localClock())
        // Let the owner start reading before older pages arrive. Background
        // refreshes keep the old snapshot until the entire update is ready.
        if (!silent && r.cursor) {
          set(r)
          refreshed.current = Date.now()
          started = true
        }
        let items = r.posts.slice(),
          cursor = r.cursor
        while (cursor) {
          const batch = await api('/api/feed?cursor=' + encodeURIComponent(cursor))
          if (check !== current.seq) return
          if (started) {
            const previous = cursor
            set((d) => {
              if (!d || d.cursor !== previous) return d
              const ids = new Set(d.posts.map((p) => p.id))
              return {
                ...d,
                cursor: batch.cursor,
                posts: [...d.posts, ...batch.posts.filter((p) => !ids.has(p.id))],
              }
            })
          } else items.push(...batch.posts)
          cursor = batch.cursor
        }
        if (started) return
        if (check === current.seq && current.pending === 0 && current.writes === write) {
          set({ ...r, posts: items, cursor: null })
          refreshed.current = Date.now()
          setError('')
        }
      } catch (e) {
        if (check !== current.seq) return
        if (started) {
          set((d) => ({ ...d, olderError: true }))
          notify('Couldn’t load older posts. Your latest items are here.', true)
        } else if (silent) notify('Sync paused. Your last loaded posts are still here.', true)
        else setError(e.message)
      }
    },
    [notify],
  )
  useEffect(() => {
    load()
  }, [load])
  useEffect(() => {
    if (!data || (active && !commentsOpen) || draft) return
    let live = true
    async function check() {
      if (document.hidden || state.current.pending) return
      try {
        const next = await api('/api/changes')
        if (
          live &&
          (next.revision !== data.revision || (next.appVersion && next.appVersion !== data.appVersion))
        )
          await load(true)
      } catch {}
    }
    const interval = setInterval(check, 12000)
    return () => {
      live = false
      clearInterval(interval)
    }
  }, [data?.revision, data?.appVersion, active, commentsOpen, draft, load])
  useEffect(() => {
    const onShow = () => {
      if (!refreshed.current) return
      if (
        !document.hidden &&
        !active &&
        !state.current.pending &&
        Date.now() - refreshed.current > 8000
      )
        load(true)
    }
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    const t = setInterval(onShow, 60000)
    return () => {
      removeEventListener('focus', onShow)
      document.removeEventListener('visibilitychange', onShow)
      clearInterval(t)
    }
  }, [active, load])
  const checkedStorage = useRef(false)
  useEffect(() => {
    if (!data?.storage?.auto || checkedStorage.current || page === 'storage') return
    checkedStorage.current = true
    api('/api/storage', { data: { action: 'auto' } })
      .then((r) => {
        if (r.freed) {
          notify('Automatic video cleanup finished. See Storage manager.')
          load(true)
        }
      })
      .catch(() => notify('Check Storage manager to retry cleanup.', true))
  }, [data?.storage?.auto, load, page, notify])
  const closeModal = useCallback(() => modal(null), [])
  function go(to) {
    closeModal()
    if (to === route) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      if (to === 'feed') load(true)
    } else location.hash = to
  }
  // Clear the previous screen's modal before the next screen becomes interactive.
  React.useLayoutEffect(() => {
    if (pendingDraft.current || page === 'capture') {
      modal({ type: 'material', incoming: pendingDraft.current || { blank: true } })
      pendingDraft.current = null
    } else if (page === 'guide')
      modal({
        type: 'guide',
        brief: param === 'briefing',
        shorts: param === 'shorts',
      })
    else if (page === 'customize')
      modal({ type: 'customize', surface: param === 'feed' ? 'feed' : 'dashboard' })
    else if (page === 'install') modal({ type: 'install' })
    else closeModal()
    document.title =
      ({
        guide: 'Posting instructions',
        customize: 'Customize modules',
        install: 'Install',
        dashboard: 'Dashboard',
        library: 'Library',
        capture: 'Save to library',
        messages:
          param === 'comments'
            ? 'Comment inbox'
            : param === 'agents'
              ? 'Discussion agents'
              : 'Group chat',
        comments: 'Comments',
        updates: 'What’s new',
        jobs: 'Job tracker',
        dates: 'D-day',
        conversations: 'Conversations',
        ask: 'Ask',
        usage: 'Usage',
        feed: param === 'unread' ? 'Unread' : 'Feed',
        watch: 'Watch',
        agents: 'Agents',
        notifications: param === 'settings' ? 'Notification settings' : 'Notifications',
        storage: 'Storage manager',
        shorts: 'Shorts',
        briefings: 'Daily briefs',
        projects: 'Projects',
        saved: 'Saved',
        topic: param,
        post: 'Post',
        project: 'Project',
      }[page] || 'Home') +
      ' · ' +
      profile.name
  }, [route])
  useEffect(() => {
    const key = (e) => {
      if (
        (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') ||
          (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName))) &&
        !active &&
        !document.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        modal({ type: 'search' })
      }
    }
    addEventListener('keydown', key)
    return () => removeEventListener('keydown', key)
  }, [active])
  const mutate = useCallback(async (path, options) => {
    const current = state.current
    current.pending++
    current.writes++
    try {
      return await api(path, options)
    } finally {
      current.pending--
      current.writes++
    }
  }, [])
  const chain = useRef(new Map())
  const update = useCallback((r) => {
    if (r.bookmarks) set((d) => ({ ...d, bookmarks: r.bookmarks }))
    if (r.postActivity)
      set((d) => {
        const postActivity = { ...d.postActivity }
        for (const [id, entry] of Object.entries(r.postActivity)) {
          const previous = postActivity[id]
          // A late read receipt must not overwrite a newer append-only thread.
          if (
            previous &&
            (entry.total < previous.total ||
              (entry.total === previous.total && entry.unread > previous.unread))
          )
            continue
          postActivity[id] = entry
        }
        return { ...d, postActivity }
      })
    if (r.post)
      set((d) => ({
        ...d,
        posts: d.posts.some((p) => p.id === r.post.id)
          ? d.posts.map((p) => (p.id === r.post.id ? r.post : p))
          : [r.post, ...d.posts],
      }))
    if (r.work)
      set((d) => {
        const latest = new Map(d.projects.map((p) => [p.id, p]))
        for (const p of r.projects || [])
          if (!latest.has(p.id) || latest.get(p.id).version <= p.version) latest.set(p.id, p)
        return {
          ...d,
          work: r.work,
          projects: [...latest.values()].sort((a, b) => b.updated - a.updated),
        }
      })
    if (r.project)
      set((d) => ({
        ...d,
        projects: d.projects.some((p) => p.id === r.project.id)
          ? d.projects.map((p) => (p.id === r.project.id ? r.project : p))
          : [r.project, ...d.projects],
      }))
    if (r.panels) set((d) => ({ ...d, panels: r.panels }))
    if (r.settings) set((d) => ({ ...d, settings: r.settings }))
    if (r.usage) set((d) => ({ ...d, usage: r.usage }))
    if (r.profile) {
      applyProfile(r.profile)
      tick(localClock())
      set((d) => ({ ...d, profile: r.profile, user: { name: r.profile.displayName } }))
    }
    if (r.widget) set((d) => ({ ...d, widgets: { ...d.widgets, [r.name]: r.widget } }))
    if (r.date)
      set((d) => ({
        ...d,
        dates: [...d.dates.filter((a) => a.id !== r.date.id), r.date].sort(dateOrder),
      }))
    if (r.removedDate) set((d) => ({ ...d, dates: d.dates.filter((a) => a.id !== r.removedDate) }))
    if (r.message)
      set((d) => ({
        ...d,
        threads: [r.message, ...d.threads.filter((a) => a.postId !== r.message.postId)].sort(
          (a, b) => b.updated - a.updated,
        ),
      }))
    if (r.cleared) set((d) => ({ ...d, threads: d.threads.filter((a) => a.postId !== r.cleared) }))
  }, [])
  async function saveDate(item, remove = false) {
    try {
      const result = await mutate('/api/dates' + (item.id ? '/' + item.id : ''), {
        method: remove ? 'DELETE' : item.id ? 'PUT' : 'POST',
        data: item,
      })
      update(result)
      return result.date
    } catch (e) {
      if (e.status === 409) await load(true)
      throw e
    }
  }
  async function saveWidget(name, value, version = data.widgets[name].version) {
    try {
      const result = await mutate('/api/widgets/' + name, { method: 'PUT', data: { value, version } })
      update(result)
      return result.widget
    } catch (e) {
      if (e.status === 409) await load(true)
      throw e
    }
  }
  const patch = useCallback(
    (id, delta) => {
      const q = chain.current,
        prev = q.get(id) || Promise.resolve()
      const job = prev
        .catch(() => {})
        .then(() => mutate('/api/posts/' + id, { method: 'PATCH', data: delta }))
        .then((result) => {
          update(result)
          return result
        })
        .finally(() => {
          if (q.get(id) === job) q.delete(id)
        })
      q.set(id, job)
      return job
    },
    [mutate, update],
  )
  const mark = useCallback(
    (id, delta, message) => {
      patch(id, delta)
        .then(() => {
          if (message) notify(message)
        })
        .catch((e) => notify(e.message, true))
    },
    [patch, notify],
  )
  const saveProject = useCallback(
    async (p) => {
      const isNew = !p.id,
        path = '/api/projects' + (p.id ? '/' + p.id : '')
      try {
        const result = await mutate(path, { method: isNew ? 'POST' : 'PUT', data: p })
        update(result)
        return result.project
      } catch (e) {
        if (e.status === 409) await load(true)
        throw e
      }
    },
    [mutate, update, load],
  )
  const watch = useCallback(
    (p, filter = 'all') => {
      modal({ type: p.removedAt ? 'reader' : 'watch', post: p, filter })
      if (!p.viewed) mark(p.id, { viewed: true })
    },
    [mark],
  )
  const openPost = useCallback(
    (p, text = false) => {
      if (!text && isJobPost(p)) {
        location.hash = 'jobs/' + p.id
        closeModal()
        return
      }
      if (p.kind === 'video' && !p.removedAt && !text) return go('watch/' + p.id)
      if (p.kind === 'short' && !text) return watch(p)
      modal({ type: 'reader', post: p })
      if (!p.viewed) mark(p.id, { viewed: true })
    },
    [mark, watch, closeModal],
  )
  const entryShown = useRef('')
  useEffect(() => {
    if (page !== 'post' && page !== 'ask') {
      entryShown.current = ''
      return
    }
    const p = data?.posts.find((x) => x.id === param)
    if (p && entryShown.current !== route) {
      entryShown.current = route
      if (page === 'ask') modal({ type: 'ask', post: p })
      else openPost(p)
    }
  }, [page, param, data, openPost])
  if (!data)
    return (
      <div className="loading">
        {error ? (
          <Empty
            icon={CloudOff}
            title="Orbit couldn’t sync"
            action={
              <button className="button primary" onClick={() => load()}>
                <RefreshCw size={17} />
                Try again
              </button>
            }
          >
            {error}
          </Empty>
        ) : (
          <img src="/icon.svg" alt="Loading Orbit" width={46} />
        )}
      </div>
    )
  const shorts = data.posts.filter((p) => p.kind === 'short' && !p.archived && !p.removedAt)
  const topics = Array.from(
    new Set([
      ...data.settings.topics,
      ...data.profile.topics,
      ...data.posts.filter((p) => !p.archived).map((p) => p.topic),
    ]),
  )
  const context = {
    ...data,
    discussionDrafts,
    setDiscussionCounts,
    draft,
    setDraft,
    now,
    saveDate,
    saveWidget,
    shorts,
    topics,
    page,
    param,
    dialogOpen: !!active,
    go,
    modal,
    closeModal,
    notify,
    load,
    mutate,
    update,
    mark,
    patch,
    saveProject,
    watch,
    openPost,
  }
  const wide =
    ['messages', 'comments', 'updates', 'jobs'].includes(page) ||
    ['watch', 'dashboard', 'install', 'usage', 'agents', 'customize'].includes(page) ||
    (page === 'guide' && param === 'usage')
  return (
    <Context.Provider value={context}>
      <NotificationProvider>
        <WorkProvider>
          <TimerProvider>
            <InteractionProvider onComments={setCommentsOpen}>
              <div className={classes('app-shell', wide && 'wide-shell')}>
                <a
                  className="skip"
                  href="#main"
                  onClick={(e) => {
                    e.preventDefault()
                    document.getElementById('main').focus()
                  }}
                >
                  Skip to content
                </a>
                <Sidebar />
                <MobileHead />
                <main id="main" tabIndex="-1">
                  {page === 'dashboard' && data.appVersion && data.appVersion !== version && (
                    <button className="button small" onClick={() => location.reload()}>
                      Reload for v{data.appVersion}
                    </button>
                  )}
                  {data.olderError && (
                    <button className="button small" onClick={() => load(true)}>
                      Retry older posts
                    </button>
                  )}
                  {data.storage?.warn && page === 'dashboard' && (
                    <a className="space-alert" href="#storage">
                      Storage warning · Review video usage →
                    </a>
                  )}
                  <Screens key={page === 'feed' ? page : route} />
                </main>
                {!wide && <Rail />}
                <Nav mobile />
              </div>
              <Dialogs active={active} />
              {toast && (
                <div className={classes('toast', toast.failed && 'bad')} role="status">
                  {!toast.failed && <CircleCheck size={17} />}
                  {toast.message}
                </div>
              )}
            </InteractionProvider>
          </TimerProvider>
        </WorkProvider>
      </NotificationProvider>
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
