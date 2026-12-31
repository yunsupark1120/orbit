import { JobPost } from './jobs.jsx'
import { isJobPost } from '../common/jobs.js'
import { profile } from '../common/profile.js'
import React, { useEffect, useState, useRef } from 'react'
import { UnreadList } from './inbox.jsx'
import { AskButton, FileLink } from './library.jsx'
import { CalendarPlus, Pin, PinOff, PanelsTopLeft } from 'lucide-react'
import {
  Heart,
  ListPlus,
  MessageCircle,
  FolderPlus,
  Bookmark,
  Ellipsis,
  Copy,
  Link2,
  Pencil,
  Archive,
  ArchiveRestore,
  Sunrise,
  ChevronLeft,
  ChevronRight,
  Play,
  Check,
  SlidersHorizontal,
  X,
  Inbox,
  Eye,
  EyeOff,
  Plus,
  NotebookPen,
  Clapperboard,
  Film,
  Sparkles,
} from 'lucide-react'
import {
  useOrbit,
  classes,
  IconButton,
  Popup,
  edition,
  relative,
  backdrop,
  clock,
  Avatar,
  MiniPost,
  Modal,
  SourceList,
  Empty,
  Tabs,
  SectionHead,
  typeName,
  copy,
  ProjectIcon,
  ProjectBar,
  tasksDone,
} from './shared.jsx'

export function PostMenu({ post: p }) {
  const [show, set] = useState(false)
  const { modal, mark, notify, closeModal } = useOrbit()
  const choice = (fn) => () => {
    set(false)
    fn()
  }
  return (
    <div className="post-menu">
      <IconButton label="Post options" aria-expanded={show} onClick={() => set(!show)}>
        <Ellipsis size={23} />
      </IconButton>
      {show && (
        <Popup close={() => set(false)}>
          <button onClick={choice(() => modal({ type: p.library ? 'material' : 'compose', post: p }))}>
            <Pencil />
            {p.library ? 'Edit material' : 'Edit post'}
          </button>
          <button onClick={choice(() => modal({ type: 'date', post: p }))}>
            <CalendarPlus />
            Add D-day
          </button>
          {!p.archived && (
            <button
              onClick={choice(() =>
                mark(
                  p.id,
                  { pinned: !p.pinnedAt },
                  p.pinnedAt ? 'Post unpinned' : 'Pinned · Find it in Library',
                ),
              )}
            >
              {p.pinnedAt ? <PinOff /> : <Pin />}
              {p.pinnedAt ? 'Unpin post' : 'Pin post'}
            </button>
          )}
          <button onClick={choice(() => modal({ type: 'reflect', post: p }))}>
            <NotebookPen />
            {p.memo ? 'Edit reflection' : 'Add a reflection'}
          </button>
          <button onClick={choice(() => modal({ type: 'postTask', post: p }))}>
            <ListPlus />
            Add task
          </button>
          <button onClick={choice(() => modal({ type: 'link', post: p }))}>
            <FolderPlus />
            Add to project
          </button>
          <button
            onClick={choice(() =>
              copy(location.origin + '/#post/' + p.id)
                .then(() => notify('Private link copied'))
                .catch((e) => notify(e.message)),
            )}
          >
            <Link2 />
            Copy private link
          </button>
          <button
            onClick={choice(() =>
              copy(
                [
                  p.title,
                  p.summary,
                  p.body,
                  ...p.cards.map((c) => c.title + '\n' + c.text),
                  ...p.sources,
                ]
                  .filter(Boolean)
                  .join('\n\n'),
              )
                .then(() => notify('Post text copied'))
                .catch((e) => notify(e.message)),
            )}
          >
            <Copy />
            Copy text
          </button>
          <button
            onClick={choice(() =>
              mark(p.id, { viewed: !p.viewed }, p.viewed ? 'Marked unread' : 'Marked as read'),
            )}
          >
            {p.viewed ? <EyeOff /> : <Eye />}Mark {p.viewed ? 'unread' : 'as read'}
          </button>
          <button
            onClick={choice(() => {
              mark(
                p.id,
                { archived: !p.archived },
                p.archived ? 'Back in your feed' : 'Archived · Find it in Saved',
              )
              closeModal()
            })}
          >
            {p.archived ? <ArchiveRestore /> : <Archive />}
            {p.archived ? 'Restore to feed' : 'Archive'}
          </button>
        </Popup>
      )}
    </div>
  )
}
function PinButton({ post: p }) {
  const { mark } = useOrbit()
  if (p.archived) return null
  return (
    <IconButton
      className={classes('post-pin', p.pinnedAt > 0 && 'pinned-mark')}
      label={p.pinnedAt ? 'Unpin post' : 'Pin post'}
      aria-pressed={!!p.pinnedAt}
      onClick={() =>
        mark(
          p.id,
          { pinned: !p.pinnedAt },
          p.pinnedAt ? 'Post unpinned' : 'Pinned · Find it in Library',
        )
      }
    >
      <Pin size={18} fill={p.pinnedAt ? 'currentColor' : 'none'} />
    </IconButton>
  )
}
export function PostHead({ post: p }) {
  const { go } = useOrbit()
  return (
    <div className="post-head">
      <Avatar author={p.author} />
      <div className="byline">
        <div>
          <strong>{p.author}</strong>
          {p.kind === 'briefing' && <Sparkles className="tiny-sparkle" size={14} />}
          <span className="byline-separator">·</span>
          <time
            dateTime={new Date(p.created).toISOString()}
            title={
              new Date(p.created).toLocaleString(undefined, { timeZone: profile.timeZone }) +
              ' ' +
              profile.timeZone
            }
          >
            {relative(p.created)}
          </time>
        </div>
        <button
          onClick={() =>
            go(p.kind === 'briefing' ? 'briefings' : 'topic/' + encodeURIComponent(p.topic))
          }
        >
          {p.kind === 'briefing' ? 'Daily briefing' : p.topic}
        </button>
      </div>
      <PinButton post={p} />
      <PostMenu post={p} />
    </div>
  )
}
export function PostActions({ post: p, dots, compact = false, slide = 0 }) {
  const { mark, modal, projects, go } = useOrbit()
  const linked = projects.some((proj) => !proj.archived && proj.links.includes(p.id))
  return (
    <div className={classes('post-actions', compact && 'compact')}>
      <IconButton
        label={p.liked ? 'Unlike' : 'Like'}
        aria-pressed={p.liked}
        className={p.liked ? 'liked' : ''}
        onClick={() => mark(p.id, { liked: !p.liked })}
      >
        <Heart fill={p.liked ? 'currentColor' : 'none'} />
      </IconButton>
      {p.library || p.archived || p.author === 'You' ? (
        <IconButton
          label={p.memo ? 'Edit reflection' : 'Add a reflection'}
          className={p.memo ? 'marked' : ''}
          onClick={() => modal({ type: 'reflect', post: p })}
        >
          <NotebookPen />
        </IconButton>
      ) : (
        <IconButton label="Comments" onClick={() => go('comments/' + p.id)}>
          <MessageCircle />
        </IconButton>
      )}
      <IconButton
        label="Add to project"
        onClick={() => modal({ type: 'link', post: p })}
        className={linked ? 'has-project' : ''}
      >
        <FolderPlus />
      </IconButton>
      {dots}
      <div className="push">
        <AskButton post={p} slide={slide} compact={compact} />
      </div>
      <IconButton
        label={p.saved ? 'Remove bookmark' : 'Save post'}
        className={classes(p.saved && 'marked')}
        aria-pressed={p.saved}
        onClick={() =>
          mark(p.id, { saved: !p.saved }, p.saved ? 'Removed from Saved' : 'Added to Saved')
        }
      >
        <Bookmark fill={p.saved ? 'currentColor' : 'none'} />
      </IconButton>
    </div>
  )
}
export function Cover({ post: p, as = 'full', onPlay }) {
  const photo = backdrop(p)
  const brief = p.kind === 'briefing',
    short = !p.removedAt && ['short', 'video'].includes(p.kind)
  const size =
    p.title.length > 70
      ? 'extra-long'
      : p.title.length > 38
        ? 'long'
        : p.title.length > 23
          ? 'medium'
          : ''
  return (
    <div
      className={classes(
        'cover',
        p.cover,
        as,
        brief && 'is-brief',
        short && 'is-short',
        photo && 'has-image',
        p.coverId && 'uploaded',
      )}
    >
      {photo && <img draggable="false" src={photo} alt="" fetchPriority={brief ? 'high' : 'auto'} />}
      {!photo && (
        <div className="orbital-art">
          <i />
          <i />
          <i />
        </div>
      )}
      <div className="cover-scrim" />
      {short && (
        <span className="duration">
          <Play size={13} fill="white" strokeWidth={0} />
          {p.duration ? clock(p.duration) : 'Play'}
        </span>
      )}
      {short && as === 'full' && (
        <span className="hero-play">
          <Play fill="currentColor" size={28} />
        </span>
      )}
      <div className="cover-type">
        {brief && (
          <span className="cover-date">
            <Sunrise size={19} />
            {edition(p.date)}
          </span>
        )}
        <span className={'cover-title ' + size}>{p.title}</span>
      </div>
    </div>
  )
}
function shortText(p, len) {
  const summary = p.summary || p.body || p.cards[0]?.text || ''
  if (summary.length <= len) return summary
  return summary.slice(0, len - 1).trimEnd() + '…'
}
export function Post({ post: p }) {
  const { openPost, mark, modal } = useOrbit()
  const [page, goPage] = useState(0),
    [pulse, setPulse] = useState(false)
  const active = p.kind === 'short' ? 0 : Math.min(page, p.cards.length)
  const firstTouch = useRef(null)
  const card = p.cards[active - 1]
  const flip = (val) => {
    goPage(val)
    if (val > 0 && !p.viewed) mark(p.id, { viewed: true })
  }
  const count = p.kind === 'short' ? 1 : p.cards.length + 1
  const dir = useRef(false),
    last = useRef(0),
    tap = useRef(0)
  useEffect(
    () => () => {
      clearTimeout(tap.current)
      clearTimeout(last.current)
    },
    [],
  )
  const onClick = (evt) => {
    if (dir.current) {
      dir.current = false
      return
    }
    if (['short', 'video'].includes(p.kind) || evt.detail === 0) {
      openPost(p)
      return
    }
    if (evt.detail >= 2 || tap.current) {
      clearTimeout(tap.current)
      tap.current = 0
      if (!p.liked) mark(p.id, { liked: true })
      setPulse(true)
      clearTimeout(last.current)
      last.current = setTimeout(() => setPulse(false), 740)
    } else
      tap.current = setTimeout(() => {
        tap.current = 0
        openPost(p)
      }, 210)
  }
  const dots =
    count > 1 ? (
      <div className="pagination" aria-label="Slides">
        {Array.from({ length: count }).map((_, i) => (
          <button
            key={i}
            type="button"
            aria-label={'Slide ' + (i + 1)}
            onClick={() => flip(i)}
            className={classes(i === active && 'selected')}
            aria-current={i === active ? 'true' : undefined}
          />
        ))}
      </div>
    ) : null
  if (isJobPost(p))
    return (
      <article className="post job-post">
        <PostHead post={p} />
        <JobPost post={p} />
        <PostActions post={p} />
        {p.memo && (
          <button className="reflection-link" onClick={() => modal({ type: 'reflect', post: p })}>
            Your reflection
          </button>
        )}
      </article>
    )
  return (
    <article className="post">
      <PostHead post={p} />
      <div
        className="slideshow"
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' && active < count - 1) flip(active + 1)
          if (e.key === 'ArrowLeft' && active > 0) flip(active - 1)
        }}
      >
        <button
          className="art"
          aria-label={
            !p.removedAt && ['short', 'video'].includes(p.kind) ? 'Play ' + p.title : 'Open ' + p.title
          }
          onClick={onClick}
          onTouchStart={(e) => {
            dir.current = false
            firstTouch.current = e.touches[0]
          }}
          onTouchEnd={(e) => {
            const start = firstTouch.current
            if (!start) return
            const end = e.changedTouches[0],
              x = start.clientX - end.clientX,
              y = Math.abs(start.clientY - end.clientY)
            if (Math.abs(x) > 42 && Math.abs(x) > y) {
              dir.current = true
              flip(Math.max(0, Math.min(count - 1, active + (x > 0 ? 1 : -1))))
            }
            firstTouch.current = null
          }}
        >
          {card ? (
            <div
              className={classes(
                'slide-text',
                p.cover,
                card.text.length > 175 && 'large-copy',
                card.text.length + card.title.length > 280 && 'very-large-copy',
              )}
              key={active}
            >
              <div className="slide-words">
                <h3>{card.title}</h3>
                <p>{card.text}</p>
              </div>
            </div>
          ) : (
            <Cover post={p} />
          )}
        </button>
        {count > 1 && (
          <span className="slide-count" aria-live="polite">
            {active + 1}/{count}
          </span>
        )}
        {active > 0 && (
          <IconButton
            className="slide-nav prev"
            label="Previous slide"
            onClick={() => flip(active - 1)}
          >
            <ChevronLeft />
          </IconButton>
        )}
        {active + 1 < count && (
          <IconButton className="slide-nav next" label="Next slide" onClick={() => flip(active + 1)}>
            <ChevronRight />
          </IconButton>
        )}
        {pulse && <Heart className="pulse-heart" fill="white" strokeWidth={0} />}
      </div>
      <PostActions post={p} dots={dots} slide={active} />
      <p className="caption">
        <strong>{p.author}</strong> {shortText(p, 178)}{' '}
        <button onClick={() => openPost(p)} className="more">
          {p.removedAt ? 'Read post' : ['short', 'video'].includes(p.kind) ? 'Watch' : 'more'}
        </button>
      </p>
      {p.memo && (
        <button className="reflection-link" onClick={() => modal({ type: 'reflect', post: p })}>
          <NotebookPen size={15} />
          <span>{p.memo}</span>
        </button>
      )}
    </article>
  )
}
export function ShortTiles({ posts, compact = false }) {
  const { watch } = useOrbit()
  return (
    <div className={classes('short-tiles', compact && 'mini-tiles')}>
      {posts.map((p) => (
        <button
          key={p.id}
          onClick={() => watch(p)}
          aria-label={'Watch ' + p.title}
          className="short-tile"
        >
          <Cover post={p} as="tile" />
        </button>
      ))}
    </div>
  )
}
export function ShortShelf() {
  const { shorts } = useOrbit()
  if (!shorts.length) return null
  return (
    <section className="short-shelf">
      <div className="side-title">
        <h2>
          <Clapperboard size={21} />
          Shorts
        </h2>
        <a href="#shorts">See all</a>
      </div>
      <ShortTiles compact posts={shorts.slice(0, 2)} />
    </section>
  )
}
export function RailProjects() {
  const { projects, modal } = useOrbit()
  const list = projects.filter((p) => !p.archived).slice(0, 3)
  return (
    <section className="rail-projects">
      <div className="side-title">
        <h2>Projects</h2>
        <a href="#projects">See all</a>
      </div>
      {list.map((p) => (
        <a key={p.id} className="project-mini" href={'#project/' + p.id}>
          <ProjectIcon project={p} />
          <div>
            <span>
              <strong>{p.title}</strong>
              {!!p.tasks.length && (
                <small>
                  {tasksDone(p)}/{p.tasks.length}
                </small>
              )}
            </span>
            <ProjectBar project={p} />
          </div>
        </a>
      ))}
      {!list.length && (
        <button className="text-button" onClick={() => modal({ type: 'project' })}>
          <Plus size={18} />
          New project
        </button>
      )}
    </section>
  )
}
export function Feed({ posts, modules }) {
  const { param, go, cursor, olderError, modal, settings, widgets } = useOrbit()
  const section = param === 'unread' ? 'unread' : param === 'latest' ? 'new' : 'for'
  const inbox = section === 'unread'
  const count = posts.reduce((n, p) => n + Number(!p.viewed), 0)
  const [show, setShow] = useState(false),
    [kind, setKind] = useState('all'),
    [unread, setUnread] = useState(false)
  React.useLayoutEffect(() => {
    setKind('all')
    setUnread(false)
    setShow(false)
  }, [section])
  const selected = unread || kind !== 'all'
  const feed = posts.filter(
    (p) => (kind === 'all' || kind === p.kind) && (inbox || !unread || !p.viewed),
  )
  if (section === 'for') {
    const affinity = new Map()
    for (const p of posts) {
      affinity.set(p.topic, (affinity.get(p.topic) || 0) + Number(p.saved) + Number(p.liked))
    }
    const score = (p) =>
      p.created +
      3600000 *
        (Math.min(5, affinity.get(p.topic) || 0) * 2 +
          ((settings.favorites || []).includes(p.topic) ? 24 : 0) +
          (p.kind === 'briefing' ? 6 : 0))
    feed.sort((a, b) => score(b) - score(a))
  }
  return (
    <>
      <div className="feed-head">
        <Tabs
          items={[
            ['for', 'For you'],
            ['new', 'Latest'],
            [
              'unread',
              <>
                Unread
                {!inbox && count > 0 && (
                  <span className="unread-badge" aria-hidden="true">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </>,
            ],
          ]}
          value={section}
          onPick={(v) => go(v === 'for' ? 'feed' : v === 'new' ? 'feed/latest' : 'feed/unread')}
          label="Feed view"
        />
        <IconButton
          label="Customize feed"
          className="feed-customize"
          onClick={() => modal({ type: 'customize', surface: 'feed' })}
        >
          <PanelsTopLeft size={19} />
        </IconButton>
        <div className="filter-wrap">
          <IconButton
            label="Filter feed"
            className={selected ? 'marked' : ''}
            aria-expanded={show}
            onClick={() => setShow(!show)}
          >
            <SlidersHorizontal size={21} />
          </IconButton>
          {show && (
            <Popup close={() => setShow(false)} className="filter-menu">
              <h4>Show in feed</h4>
              {[
                ['all', 'All posts'],
                ['note', 'Notes'],
                ['briefing', 'Briefings'],
                ['short', 'Shorts'],
                ['video', 'Videos'],
              ].map(([k, t]) => (
                <button
                  key={k}
                  onClick={() => {
                    setKind(k)
                    setShow(false)
                  }}
                >
                  {t}
                  {kind === k && <Check className="push" />}
                </button>
              ))}
              <hr />
              {!inbox && (
                <button
                  onClick={() => {
                    setUnread(!unread)
                    setShow(false)
                  }}
                >
                  Unread only{unread && <Check className="push" />}
                </button>
              )}
              <button
                onClick={() => {
                  setShow(false)
                  modal({ type: 'topics' })
                }}
              >
                Customize topics
              </button>
            </Popup>
          )}
        </div>
      </div>
      {selected && (
        <div className="filters-line">
          <button
            onClick={() => {
              setKind('all')
              setUnread(false)
            }}
          >
            {[unread ? 'Unread' : '', kind === 'all' ? '' : typeName[kind]].filter(Boolean).join(' ') ||
              'All'}
            <X size={14} />
          </button>
        </div>
      )}
      {inbox ? (
        <UnreadList posts={feed} filtered={selected} clear={() => setKind('all')} />
      ) : (
        <>
          {!selected && modules}
          {!feed.length && !cursor && !olderError && (
            <Empty
              icon={Inbox}
              title={
                unread
                  ? kind === 'all'
                    ? 'You’re caught up'
                    : 'No unread posts match'
                  : 'No posts here yet'
              }
              action={
                selected ? (
                  <button
                    className="button"
                    onClick={() => {
                      setKind('all')
                      setUnread(false)
                    }}
                  >
                    Show all
                  </button>
                ) : (
                  <button className="button primary" onClick={() => modal({ type: 'compose' })}>
                    Create a post
                  </button>
                )
              }
            />
          )}
          {feed.map((p, i) => (
            <React.Fragment key={p.id}>
              <Post post={p} />
              {i === 0 &&
                kind === 'all' &&
                !unread &&
                !widgets.layout.value.feed.includes('shorts') && (
                  <div className="mobile-shelf">
                    <ShortShelf />
                  </div>
                )}
            </React.Fragment>
          ))}
          {feed.length > 2 && !cursor && !olderError && <div className="end-feed">End of feed</div>}
        </>
      )}
    </>
  )
}
export function Saved() {
  const { posts } = useOrbit()
  const [section, set] = useState('saved')
  const items = posts.filter((p) => (section === 'archived' ? p.archived : !p.archived && !!p[section]))
  return (
    <>
      <SectionHead name="Saved" />
      <Tabs
        items={[
          ['saved', 'Bookmarks'],
          ['liked', 'Liked'],
          ['memo', 'Reflections'],
          ['archived', 'Archived'],
        ]}
        value={section}
        onPick={set}
      />
      {!items.length ? (
        <Empty
          icon={
            section === 'memo'
              ? MessageCircle
              : section === 'liked'
                ? Heart
                : section === 'archived'
                  ? Archive
                  : Bookmark
          }
          title={
            section === 'saved'
              ? 'Your reading list is empty'
              : section === 'liked'
                ? 'No likes yet'
                : section === 'memo'
                  ? 'Keep your thoughts here'
                  : 'Nothing archived'
          }
          action={
            <a className="button" href="#feed">
              Explore feed
            </a>
          }
        >
          {
            {
              saved: 'Tap the bookmark on any post to keep it here.',
              liked: 'Posts you like will appear here.',
              memo: 'Choose Add a reflection in a post’s options to keep a private note.',
              archived: 'Archive a post from its options menu to move it here.',
            }[section]
          }
        </Empty>
      ) : (
        items.map((p) => <Post key={p.id} post={p} />)
      )}
    </>
  )
}
export function Briefings() {
  const { posts, modal } = useOrbit()
  const briefs = posts
    .filter((p) => p.kind === 'briefing' && !p.archived)
    .sort((a, b) => b.date.localeCompare(a.date))
  return (
    <>
      <SectionHead name="Daily briefs">
        <button className="button small" onClick={() => modal({ type: 'compose', kind: 'briefing' })}>
          <Plus size={16} />
          New brief
        </button>
      </SectionHead>
      {briefs.length ? (
        <>
          <Post post={briefs[0]} />
          {briefs.length > 1 && (
            <section className="section-list">
              <h2>Past briefings</h2>
              {briefs.slice(1).map((p) => (
                <MiniPost key={p.id} post={p} />
              ))}
            </section>
          )}
        </>
      ) : (
        <Empty icon={Sunrise} title="Your briefings will appear here" />
      )}
      <button className="help-strip" onClick={() => modal({ type: 'guide', brief: true })}>
        <Sunrise size={22} />
        <span>
          <strong>Set up your briefing</strong>
          <small>Copy instructions for your agent.</small>
        </span>
        <ChevronRight size={19} />
      </button>
    </>
  )
}
export function Shorts() {
  const { shorts, modal } = useOrbit()
  return (
    <>
      <SectionHead name="Shorts">
        <button className="button small" onClick={() => modal({ type: 'compose', kind: 'short' })}>
          <Plus size={16} />
          New short
        </button>
      </SectionHead>
      {shorts.length ? (
        <ShortTiles posts={shorts} />
      ) : (
        <Empty icon={Film} title="Share a short with yourself">
          Upload a video or create a timed story with cards.
        </Empty>
      )}
    </>
  )
}
export function Reader({ post: p }) {
  const { closeModal, watch, projects, modal } = useOrbit()
  const links = projects.filter((x) => x.links.includes(p.id) && !x.archived)
  return (
    <Modal
      title={p.kind === 'briefing' ? 'Daily brief' : p.topic}
      onClose={closeModal}
      className="reader"
      headerAction={<PinButton post={p} />}
    >
      <div className="reader-body">
        <button
          className="reader-art"
          disabled={p.kind !== 'short' || !!p.removedAt}
          onClick={() => watch(p)}
        >
          <Cover post={p} />
        </button>
        <div className="reader-pad">
          <PostActions post={p} />
          {p.removedAt && (
            <a className="space-alert" href="#storage">
              Video removed · See recreation options →
            </a>
          )}
          <div className="reader-meta">
            <Avatar author={p.author} />
            <strong>{p.author}</strong> ·{' '}
            {p.date
              ? edition(p.date, true)
              : new Date(p.created).toLocaleDateString('en-US', {
                  month: 'long',
                  day: 'numeric',
                  year: 'numeric',
                })}
            <PostMenu post={p} />
          </div>
          {p.summary && <p className="lead">{p.summary}</p>}
          {p.body && (
            <>
              {p.kind === 'short' && <h3>Transcript</h3>}
              <p>{p.body}</p>
            </>
          )}
          {p.cards.map((c, i) => (
            <section className="read-section" key={i}>
              <h3>{c.title}</h3>
              <p>{c.text}</p>
            </section>
          ))}
          <FileLink post={p} />
          <SourceList sources={p.sources} />
          {p.memo && (
            <button className="reflection" onClick={() => modal({ type: 'reflect', post: p })}>
              <strong>Your reflection</strong>
              <span>{p.memo}</span>
            </button>
          )}
          {links.length > 0 && (
            <section className="links-section">
              <h4>In your projects</h4>
              {links.map((proj) => (
                <a href={'#project/' + proj.id} onClick={closeModal} key={proj.id}>
                  <ProjectIcon project={proj} />
                  {proj.title}
                </a>
              ))}
            </section>
          )}
        </div>
      </div>
    </Modal>
  )
}
