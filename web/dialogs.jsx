import { History } from 'lucide-react'
import { version } from '../package.json'
import { shortsGuide } from '../common/shorts-guide.js'
import { profile, agentPrompt, localDay } from '../common/profile.js'
import React, { useState, useRef } from 'react'
import { PanelsTopLeft, Gauge, Pin, CalendarDays } from 'lucide-react'
import {
  Bell,
  Plus,
  Check,
  Search,
  ChevronRight,
  MessageSquarePlus,
  Download,
  LockKeyhole,
  Image as Picture,
  Film,
  X,
  BookOpenText,
  Video,
  Star,
  Clock,
  RotateCw,
  ChevronDown,
} from 'lucide-react'
import {
  useOrbit,
  IconButton,
  TopicMark,
  Modal,
  Tabs,
  Select,
  Empty,
  Submit,
  ErrorLine,
  MiniPost,
  ProjectIcon,
  Avatar,
  classes,
  copy,
  api,
  allText,
  useBusy,
  looks,
  clock,
  backdrop,
} from './shared.jsx'
import { InstallSetting } from './install.jsx'

export function Reflection({ post: p, onClose }) {
  const { patch, notify } = useOrbit()
  const [text, set] = useState(p.memo)
  const { run, busy, error } = useBusy()
  const save = (value) =>
    run(async () => {
      await patch(p.id, { memo: value })
      onClose()
      notify(value.trim() ? 'Reflection saved' : 'Reflection removed')
    })
  return (
    <Modal title="Your reflection" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          save(text)
        }}
      >
        <p className="context-title">{p.title}</p>
        <textarea
          aria-label="Private reflection"
          data-autofocus
          rows={6}
          maxLength={6000}
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder="What do you want to remember?"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault()
              save(text)
            }
          }}
        />
        <p className="hint lock-hint">
          <LockKeyhole size={14} />
          Private to your Orbit. Find it in Saved.
        </p>
        <ErrorLine text={error} />
        <div className="form-foot">
          {p.memo && (
            <button className="text-button danger" type="button" onClick={() => save('')}>
              Remove
            </button>
          )}
          <Submit busy={busy} disabled={!text.trim()}>
            Save reflection
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
export function SearchDialog({ onClose }) {
  const { posts, projects, topics, go } = useOrbit()
  const [q, set] = useState('')
  const query = q.toLocaleLowerCase().trim()
  const results = posts
    .filter((p) => (!!query || !p.archived) && allText(p).includes(query))
    .slice(0, query ? 60 : 5)
  const plans = projects.filter(
    (p) =>
      !p.archived &&
      [p.title, p.description, ...p.tasks.map((t) => t.title)]
        .join(' ')
        .toLocaleLowerCase()
        .includes(query),
  )
  return (
    <Modal onClose={onClose} title="Search Orbit" className="search-modal">
      <div className="form">
        <div className="search-field">
          <Search size={19} />
          <input
            type="search"
            aria-label="Search posts, projects and reflections"
            data-autofocus
            placeholder="Posts, projects, reflections…"
            value={q}
            onChange={(e) => set(e.target.value)}
          />
        </div>
        {!query && (
          <div className="quick-topics">
            {topics.slice(0, 7).map((t) => (
              <button key={t} onClick={() => go('topic/' + encodeURIComponent(t))}>
                <TopicMark topic={t} />
                {t}
              </button>
            ))}
          </div>
        )}
        {plans.length > 0 && (
          <section className="results">
            <h4>Projects</h4>
            {plans.map((p) => (
              <button className="choice-row" key={p.id} onClick={() => go('project/' + p.id)}>
                <ProjectIcon project={p} />
                {p.title}
                <ChevronRight size={17} />
              </button>
            ))}
          </section>
        )}
        {results.length > 0 && (
          <section className="results">
            <h4>{query ? 'Matching posts' : 'Recent posts'}</h4>
            {results.map((p) => (
              <MiniPost key={p.id} post={p} />
            ))}
          </section>
        )}
        {!plans.length && !results.length && (
          <Empty title="No results" icon={Search}>
            Try another word or topic.
          </Empty>
        )}
      </div>
    </Modal>
  )
}
export function TopicDialog({ onClose }) {
  const { topics, settings, mutate, update, notify, go } = useOrbit()
  const [form, set] = useState(settings),
    [term, write] = useState('')
  const { run, busy, error } = useBusy()
  const save = async (change) => {
    const extra = term.trim(),
      result = { ...change }
    if (extra) {
      const name = topics.find((s) => s.toLowerCase() === extra.toLowerCase()) || extra
      result.topics = [name, ...result.topics.filter((t) => t !== name)]
      result.favorites = [name, ...result.favorites.filter((t) => t !== name)]
    }
    const r = await mutate('/api/preferences', { method: 'PUT', data: result })
    update(r)
    onClose()
    notify('Topics updated')
  }
  const visible = [...new Set([...topics, ...form.topics])]
  return (
    <Modal title="My topics" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          run(() => save(form))
        }}
      >
        <p className="hint">
          Star the topics you want to see first in For you. Open a topic to see all its posts.
        </p>
        <label>
          Add a topic
          <input
            maxLength={36}
            value={term}
            onChange={(e) => write(e.target.value)}
            placeholder="e.g. Design systems"
          />
        </label>
        <div className="manage-topics">
          {visible.map((t) => {
            const picked = form.favorites.includes(t)
            return (
              <div key={t} className="manage-row">
                <button type="button" onClick={() => go('topic/' + encodeURIComponent(t))}>
                  <TopicMark topic={t} />
                  {t}
                </button>
                <IconButton
                  label={(picked ? 'Unstar ' : 'Star ') + t}
                  aria-pressed={picked}
                  onClick={() =>
                    set({
                      ...form,
                      favorites: picked
                        ? form.favorites.filter((v) => v !== t)
                        : [t, ...form.favorites],
                    })
                  }
                >
                  <Star size={19} fill={picked ? 'currentColor' : 'none'} />
                </IconButton>
              </div>
            )
          })}
        </div>
        <ErrorLine text={error} />
        <div className="form-foot">
          <Submit busy={busy}>Save topics</Submit>
        </div>
      </form>
    </Modal>
  )
}
export function SettingsDialog({ onClose }) {
  const { posts, projects, settings, dates, user, modal, load, notify, go, widgets, usage } = useOrbit()
  function exportData() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            exportedAt: new Date().toISOString(),
            posts,
            projects,
            settings,
            dates,
            widgets,
            usage,
            profile,
          },
          null,
          2,
        ),
      ],
      { type: 'application/json' },
    )
    const url = URL.createObjectURL(blob),
      a = document.createElement('a')
    a.href = url
    a.download = 'orbit-' + new Date().toISOString().slice(0, 10) + '.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1500)
  }
  return (
    <Modal title="Settings" onClose={onClose}>
      <div className="form">
        <div className="settings-account">
          <Avatar author="You" />
          <div>
            <strong>{user.name}</strong>
            <small>
              <LockKeyhole size={14} />
              Private workspace
            </small>
          </div>
        </div>
        <div className="settings-rows">
          <button onClick={() => go('updates')} aria-label="What’s new">
            <History />
            <span>
              What’s new
              <small className="build-version">
                {version.includes('-') ? 'Development build' : 'Stable release'} · v{version}
              </small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => modal({ type: 'workspace' })}>
            <PanelsTopLeft />
            <span>
              Workspace<small>Name, color, time zone and writing preferences</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => go('agents')}>
            <MessageSquarePlus />
            <span>
              Agents<small>Connections, tokens and access</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => modal({ type: 'guide' })}>
            <MessageSquarePlus />
            <span>
              Agent instructions<small>Copy a prompt for a post or briefing</small>
            </span>
            <ChevronRight />
          </button>
          <button aria-label="Notification preferences" onClick={() => go('notifications/settings')}>
            <Bell />
            <span>
              Notifications<small>Choose alerts, phone delivery and quiet hours</small>
            </span>
            <ChevronRight />
          </button>
          <InstallSetting />
          <button onClick={() => go('storage')}>
            <Gauge />
            <span>
              Storage manager<small>Review videos, backups and cleanup rules</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => modal({ type: 'customize' })}>
            <PanelsTopLeft />
            <span>
              Customize modules<small>Pin and reorder Dashboard and Feed</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => go('usage')}>
            <Gauge />
            <span>
              Usage<small>Custom counters and reset times</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => go('library/pinned')}>
            <Pin />
            <span>
              Pinned posts<small>Revisit posts and materials</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => go('dates')}>
            <CalendarDays />
            <span>
              D-day<small>Review deadlines and events</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={() => modal({ type: 'topics' })}>
            <Star />
            <span>
              My topics<small>Choose what appears first</small>
            </span>
            <ChevronRight />
          </button>
          <button onClick={exportData}>
            <Download />
            <span>
              Export my data
              <small>Posts, projects, dates, modules and readings. Media and chats are separate.</small>
            </span>
            <ChevronRight />
          </button>
          <button
            onClick={() => {
              onClose()
              load(true)
            }}
          >
            <RotateCw />

            <span>
              Refresh Orbit<small>Check for new posts</small>
            </span>
            <ChevronRight />
          </button>
          <button
            onClick={async () => {
              try {
                await api('/auth/logout', { data: {} })
                location.replace('/')
              } catch (e) {
                notify(e.message, true)
              }
            }}
          >
            <LockKeyhole />
            <span>
              Sign out<small>End this browser session</small>
            </span>
            <ChevronRight />
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function GuideDialog({ onClose, brief = false, shorts = false }) {
  const { notify, go } = useOrbit()
  const [type, setType] = useState(shorts ? 'short' : brief ? 'briefing' : 'post')
  const prompt =
    agentPrompt(profile, location.origin, type === 'briefing') +
    (type === 'short' ? '\n\n' + shortsGuide(profile.videoInstructions) : '')
  return (
    <Modal title="Agent instructions" onClose={onClose}>
      <div className="form">
        <Tabs
          items={[
            ['post', 'Post'],
            ['briefing', 'Briefing'],
            ['short', 'Short'],
          ]}
          value={type}
          onPick={setType}
        />
        <p className="hint">
          Connected agents can read these preferences through <code>orbit_posting_guide</code>. Copy
          this prompt for a new task or a recurring brief in your agent.
        </p>
        <textarea
          aria-label="Agent instructions"
          readOnly
          value={prompt}
          rows={11}
          onFocus={(e) => e.target.select()}
        />
        <button
          className="button primary"
          onClick={() =>
            copy(prompt).then(
              () => notify('Instructions copied'),
              (e) => notify(e.message, true),
            )
          }
        >
          Copy instructions
        </button>
        <button
          className="button"
          onClick={() => {
            onClose()
            go('agents')
          }}
        >
          Manage connections
        </button>
      </div>
    </Modal>
  )
}
const blankCard = () => ({ title: '', text: '' })
function CoverPicker({ value, change }) {
  return (
    <fieldset>
      <legend>Cover</legend>
      <div className="cover-options">
        {looks.map((look) => {
          const bg = backdrop({ cover: look })
          return (
            <button
              className={classes('cover-opt', look, value === look && 'chosen')}
              aria-pressed={value === look}
              type="button"
              aria-label={look + ' cover'}
              key={look}
              onClick={() => change(look)}
            >
              {bg && <img src={bg} alt="" />}
              {look === value && <Check size={18} />}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
function UploadButton({ file, has, video, onFile, clear }) {
  const id = React.useId(),
    ref = useRef()
  const I = video ? Film : Picture
  return (
    <div className="upload-wrap">
      <label className={classes('upload', file || has ? 'has-file' : '')} htmlFor={id}>
        <I size={18} />
        <span>
          {file?.name ||
            (has
              ? video
                ? 'Replace video'
                : 'Current image'
              : video
                ? 'Upload video'
                : 'Upload image')}
        </span>
        <input
          id={id}
          ref={ref}
          type="file"
          accept={video ? 'video/mp4,video/webm' : 'image/jpeg,image/png,image/webp'}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
      </label>
      {(file || (has && !video)) && (
        <IconButton label={video ? 'Remove video' : 'Remove image'} onClick={clear}>
          <X size={16} />
        </IconButton>
      )}
    </div>
  )
}
async function videoLength(file) {
  const el = document.createElement('video'),
    url = URL.createObjectURL(file)
  try {
    return await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('The video took too long to open. Try a smaller file.')),
        12000,
      )
      el.preload = 'metadata'
      el.onloadedmetadata = () => {
        clearTimeout(timer)
        resolve(el.duration)
      }
      el.onerror = () => {
        clearTimeout(timer)
        reject(new Error('Couldn’t play this video. Try an H.264 MP4.'))
      }
      el.src = url
    })
  } finally {
    el.removeAttribute('src')
    el.load()
    URL.revokeObjectURL(url)
  }
}
function CutHistory({ post, restore, busy, dirty }) {
  const [open, toggle] = useState(false),
    [page, setPage] = useState(null),
    [cut, select] = useState(null)
  const [text, setText] = useState(false)
  const { run, busy: loading, error } = useBusy()
  const load = (before) =>
    run(async () => {
      const res = await api('/api/posts/' + post.id + '/versions' + (before ? '?before=' + before : ''))
      if (res.version !== post.version)
        throw new Error('This short changed. Reopen the editor to see the latest cut.')
      setPage({ ...res, versions: [...(before ? page.versions : []), ...res.versions] })
    })
  return (
    <section className="cut-history">
      <button
        type="button"
        className="cuts-toggle"
        aria-expanded={open}
        onClick={() => {
          toggle(!open)
          if (!open && !page) load()
        }}
      >
        <Clock size={16} />
        Previous versions
        <ChevronDown size={16} />
      </button>
      {open && (
        <div className="cuts-list">
          {page?.versions.length === 0 && (
            <p className="hint">When you replace this short, you can restore earlier cuts here.</p>
          )}
          {page?.versions.map((v) => (
            <button
              key={v.version}
              type="button"
              className="cut-option"
              aria-pressed={v.version === cut?.version}
              onClick={() => {
                select(v.version === cut?.version ? null : v)
                setText(false)
              }}
            >
              <span>
                Version {v.version} ·{' '}
                {v.type === 'cards' ? v.cardCount + ' cards' : v.duration ? clock(v.duration) : 'Video'}
              </span>
              <small>
                {new Date(v.replacedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </small>
            </button>
          ))}
          {loading && <p className="hint">Loading versions…</p>}
          <ErrorLine text={error} />
          {page?.nextBeforeVersion && (
            <button
              type="button"
              className="button"
              disabled={loading}
              onClick={() => load(page.nextBeforeVersion)}
            >
              Older versions
            </button>
          )}
          {cut && (
            <div className="cut-preview">
              {cut.play ? (
                <video
                  key={cut.version}
                  controls
                  playsInline
                  preload="metadata"
                  src={new URL(cut.play).pathname}
                />
              ) : (
                <strong>{cut.firstCard}</strong>
              )}
              <label>
                <input type="checkbox" checked={text} onChange={(e) => setText(e.target.checked)} />
                Also restore the earlier transcript
              </label>
              <p className="hint">
                {dirty
                  ? 'Save or discard your pending edits before restoring.'
                  : 'Your current cut will be saved here. The post link stays the same.'}
              </p>
              <button
                type="button"
                className="button primary"
                disabled={dirty || busy}
                onClick={() => restore(cut.version, text)}
              >
                Restore version {cut.version}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
export function Composer({ onClose, post: p, kind = 'note', topic }) {
  const { mutate, update, notify, go, projects, topics, load } = useOrbit()
  const [form, set] = useState(
    p || {
      kind,
      title: kind === 'briefing' ? profile.briefingName : '',
      date: localDay(),
      topic: topic || '',
      body: '',
      summary: '',
      cover: kind === 'briefing' ? 'dawn' : kind === 'short' ? 'glass' : 'violet',
      projectId: '',
      cards: [],
      sources: [],
    },
  )
  const [extra, toggle] = useState(!!(p?.sources?.length || p?.summary))
  const [sourceText, sources] = useState((p?.sources || []).join('\n'))
  const [image, pickImg] = useState(null),
    [video, pickVid] = useState(null)
  const [mode, setMode] = useState(
    !p?.removedAt && p?.cards?.length && p?.kind === 'short' && !p.videoId ? 'cards' : 'video',
  )
  const { run, busy, error, setError } = useBusy()
  const pending = useRef(new Map()),
    requestId = useRef(crypto.randomUUID())
  const change = (delta) => set((f) => ({ ...f, ...delta }))
  const brief = form.kind === 'briefing',
    long = form.kind === 'video',
    short = long || form.kind === 'short',
    slides = short && !long && mode === 'cards'
  const [progress, setProgress] = useState(null)
  function choose(k) {
    if (k === form.kind) return
    change({
      kind: k,
      cover: k === 'briefing' ? 'dawn' : k === 'short' ? 'glass' : 'violet',
      title:
        form.title === profile.briefingName
          ? ''
          : form.title || (k === 'briefing' ? profile.briefingName : ''),
    })
    setError('')
  }
  const setCard = (i, delta) =>
    change({ cards: form.cards.map((c, j) => (j === i ? { ...c, ...delta } : c)) })
  const chooseFile = (file, video) => {
    if (file.size > (video && long ? 1024 : 48) * 1024 * 1024) {
      setError(video && long ? 'Select a video up to 1 GB.' : 'The file must be under 48 MB.')
      return
    }
    if (
      !(video ? ['video/mp4', 'video/webm'] : ['image/png', 'image/webp', 'image/jpeg']).includes(
        file.type,
      )
    ) {
      setError(video ? 'Use MP4 or WebM.' : 'Use a JPEG, PNG or WebP image.')
      return
    }
    setError('')
    if (video) pickVid(file)
    else pickImg(file)
  }
  async function upload(file) {
    if (pending.current.has(file)) return pending.current.get(file)
    if (file.size > 48 * 1024 * 1024) {
      if (!long || file !== video) throw Error('For large videos select Video.')
      const base = '/api/watch/uploads'
      const { id, part } = await mutate(base, { data: { size: file.size, mime: file.type } })
      try {
        for (let i = 0; i * part < file.size; i++) {
          setProgress(Math.floor((100 * i * part) / file.size))
          await mutate(base + '/' + id + '/' + i, {
            method: 'PUT',
            file: file.slice(i * part, (i + 1) * part, file.type),
          })
        }
      } finally {
        setProgress(null)
      }
      pending.current.set(file, id)
      return id
    }
    const r = await mutate('/api/media', { file })
    pending.current.set(file, r.id)
    return r.id
  }
  const restore = (restoreVersion, restoreTranscript) =>
    run(async () => {
      const result = await mutate('/api/posts/' + p.id + '/versions', {
        data: { version: p.version, restoreVersion, restoreTranscript },
      })
      update(result)
      onClose()
      notify('Version ' + restoreVersion + ' restored')
    })
  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      const ready = {
        ...form,
        sources: sourceText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        requestId: requestId.current,
      }
      if (!ready.title.trim()) throw new Error('Add a title for your post.')
      if (
        !short &&
        !ready.body.trim() &&
        !ready.cards.length &&
        !ready.summary.trim() &&
        !image &&
        !ready.coverId
      )
        throw new Error('Add a thought, an image or a card to this post.')
      if (short && !slides) {
        if (!p) ready.cards = []
        if (!video && !form.videoId)
          throw new Error(long ? 'Choose a video.' : 'Choose a video, or switch to timed cards.')
        if (video) {
          const seconds = await videoLength(video)
          if (!isFinite(seconds) || seconds > (long ? 14400 : 600))
            throw new Error(
              long ? 'Choose a video up to four hours long.' : 'Use a video up to ten minutes long.',
            )
          ready.duration = seconds
          ready.videoId = await upload(video)
        }
      } else if (slides) {
        if (ready.cards.length < 2) throw new Error('Write at least two cards.')
        delete ready.videoId
      }
      if (image) ready.coverId = await upload(image)
      const result = await mutate(p ? '/api/posts/' + p.id : '/api/posts', {
        method: p ? 'PUT' : 'POST',
        data: ready,
      })
      update(result)
      onClose()
      notify(
        p
          ? short && !slides && video
            ? p.removedAt
              ? 'Video uploaded'
              : 'Video replaced · Previous cut saved'
            : 'Post updated'
          : result.created
            ? 'Posted to Orbit'
            : 'Already posted',
      )
      if (!p) {
        go(long ? 'watch/' + result.post.id : 'feed')
        if (ready.projectId) await load(true)
      }
    })
  }
  return (
    <Modal
      title={p ? 'Edit post' : 'New post'}
      onClose={busy ? () => {} : onClose}
      className="composer"
    >
      <form className="form" onSubmit={submit}>
        {!p && (
          <Tabs
            items={[
              ['note', 'Note'],
              ['briefing', 'Daily brief'],
              ['short', 'Short'],
              ['video', 'Video'],
            ]}
            value={form.kind}
            onPick={choose}
          />
        )}
        {brief && !p && (
          <label>
            Edition date
            <input
              type="date"
              required
              value={form.date}
              onChange={(e) => change({ date: e.target.value })}
            />
          </label>
        )}
        <label>
          Title
          <input
            data-autofocus
            required
            maxLength={110}
            value={form.title}
            placeholder={brief ? profile.briefingName : 'Give it a headline'}
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        {short && !long && (
          <a className="shorts-guide-link" href="#guide/shorts" target="_blank" rel="noreferrer">
            <BookOpenText size={17} /> Shorts production guide ↗
          </a>
        )}
        {short && !long && (
          <div className="mode-options">
            {[
              ['video', 'Video', Video],
              ['cards', 'Timed cards', Clock],
            ].map(([v, label, I]) => (
              <button
                type="button"
                key={v}
                aria-pressed={v === mode}
                className={v === mode ? 'active' : ''}
                onClick={() => {
                  setMode(v)
                  if (v === 'cards' && form.cards.length < 2)
                    change({
                      cards: [
                        ...form.cards,
                        ...Array.from({ length: 2 - form.cards.length }, blankCard),
                      ],
                    })
                }}
              >
                <I size={16} />
                {label}
              </button>
            ))}
          </div>
        )}
        {short && !slides && (
          <div>
            <UploadButton
              video
              file={video}
              has={form.videoId}
              onFile={(f) => chooseFile(f, true)}
              clear={() => pickVid(null)}
            />
            <p className="hint upload-hint">
              {progress !== null
                ? 'Uploading ' + progress + '%'
                : long
                  ? 'MP4 or WebM · Up to 1 GB and 4 hours'
                  : 'MP4 or WebM · Up to 48 MB and 10 minutes'}
            </p>
            {p && video && (
              <p className="hint upload-hint">
                Saving replaces the video on this post. You can restore the previous version.
              </p>
            )}
          </div>
        )}
        {p && short && (
          <CutHistory
            post={p}
            busy={busy}
            restore={restore}
            dirty={
              !!(
                image ||
                video ||
                JSON.stringify(form) !== JSON.stringify(p) ||
                sourceText !== (p.sources || []).join('\n')
              )
            }
          />
        )}
        <label>
          {short ? 'Description or transcript' : brief ? 'Briefing' : 'Note'}
          <textarea
            rows={short ? 2 : 4}
            maxLength={15000}
            value={form.body || ''}
            placeholder={short ? 'What’s the takeaway?' : 'What’s worth remembering?'}
            onChange={(e) => change({ body: e.target.value })}
          />
        </label>
        {(!short || slides) && (
          <div className="card-editor">
            {slides && (
              <p className="hint">
                Add 2–8 cards. Each plays for 5 seconds as a silent vertical story.
              </p>
            )}
            {form.cards.map((c, i) => (
              <div className="card-input" key={i}>
                <div>
                  <strong>Card {i + 1}</strong>
                  <IconButton
                    label={'Remove card ' + (i + 1)}
                    onClick={() => change({ cards: form.cards.filter((_, idx) => idx !== i) })}
                  >
                    <X size={17} />
                  </IconButton>
                </div>
                <input
                  aria-label={'Card ' + (i + 1) + ' heading'}
                  placeholder="Heading"
                  required
                  maxLength={slides ? 65 : 90}
                  value={c.title}
                  onChange={(e) => setCard(i, { title: e.target.value })}
                />
                <textarea
                  aria-label={'Card ' + (i + 1) + ' text'}
                  placeholder="One clear idea"
                  required
                  maxLength={slides ? 220 : 480}
                  rows={2}
                  value={c.text}
                  onChange={(e) => setCard(i, { text: e.target.value })}
                />
              </div>
            ))}
            {form.cards.length < 8 && (
              <button
                type="button"
                className="text-button"
                onClick={() => change({ cards: [...form.cards, blankCard()] })}
              >
                <Plus size={16} />
                Add card
              </button>
            )}
          </div>
        )}
        <div className="two-fields">
          <label>
            Topic
            <input
              list="orbit-topics"
              placeholder={brief ? profile.briefingName : short ? 'Learning' : 'Notes'}
              maxLength={36}
              value={form.topic}
              onChange={(e) => change({ topic: e.target.value })}
            />
            <datalist id="orbit-topics">
              {topics.map((t) => (
                <option value={t} key={t} />
              ))}
            </datalist>
          </label>
          {!p && (
            <label>
              Project
              <Select value={form.projectId} onChange={(e) => change({ projectId: e.target.value })}>
                <option value="">None</option>
                {projects
                  .filter((proj) => !proj.archived)
                  .map((proj) => (
                    <option value={proj.id} key={proj.id}>
                      {proj.title}
                    </option>
                  ))}
              </Select>
            </label>
          )}
        </div>
        {!image && !form.coverId && (
          <CoverPicker value={form.cover} change={(cover) => change({ cover })} />
        )}
        <UploadButton
          file={image}
          has={form.coverId}
          onFile={(f) => chooseFile(f, false)}
          clear={() => {
            pickImg(null)
            change({ coverId: '' })
          }}
        />
        <button
          type="button"
          className="extra-toggle"
          aria-expanded={extra}
          onClick={() => toggle(!extra)}
        >
          Summary and sources
          <ChevronDown size={17} />
        </button>
        {extra && (
          <>
            <label>
              Feed summary
              <textarea
                rows={2}
                maxLength={500}
                value={form.summary || ''}
                placeholder="A short caption"
                onChange={(e) => change({ summary: e.target.value })}
              />
            </label>
            <label>
              Source links
              <textarea
                value={sourceText}
                rows={2}
                onChange={(e) => sources(e.target.value)}
                placeholder="One https:// link per line"
              />
            </label>
          </>
        )}
        <div className="form-foot sticky-foot">
          <ErrorLine text={error} />
          <span className="lock-hint">
            <LockKeyhole size={14} />
            Private workspace
          </span>
          <Submit busy={busy} disabled={busy}>
            {busy ? 'Saving…' : p ? 'Save changes' : 'Post'}
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
