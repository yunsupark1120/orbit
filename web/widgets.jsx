import { BriefcaseBusiness } from 'lucide-react'
import { githubItemURL, itemName, itemState, itemKey, attention } from '../common/work.js'
import React, { useState, useEffect, useRef } from 'react'
import {
  Plus,
  Pin,
  PinOff,
  ChevronUp,
  ChevronDown,
  ListTodo,
  PencilLine,
  Timer,
  RotateCcw,
  Check,
  Play,
  Pause,
  Sunrise,
  FolderOpen,
  Clapperboard,
  MessagesSquare,
  Github,
  ArrowUpRight,
  GitPullRequest,
  LibraryBig,
  Gauge,
  PanelsTopLeft,
  CalendarDays,
  X,
  Pencil,
} from 'lucide-react'
import { useOrbit, classes, Modal, ErrorLine, useBusy, Tabs, IconButton, relative } from './shared.jsx'
import { MODULES, layouts, selectedLayout, pinsOf } from '../common/layout.js'
import { presets, resetTimer, timerView, focusAction } from '../common/timer.js'
import { MaterialRow } from './library.jsx'
import { sharedMaterial } from './receive.js'

const moduleIcons = {
  jobs: BriefcaseBusiness,
  panels: PanelsTopLeft,
  brief: Sunrise,
  days: CalendarDays,
  pins: Pin,
  usage: Gauge,
  projects: FolderOpen,
  work: GitPullRequest,
  github: Github,
  materials: LibraryBig,
  threads: MessagesSquare,
  checklist: ListTodo,
  scratch: PencilLine,
  timer: Timer,
  shorts: Clapperboard,
  links: PanelsTopLeft,
}
const hints = {
  jobs: 'Applications, next steps and follow-up dates',
  panels: 'Latest reports from your connections',
  brief: 'The most recent agent briefing',
  days: 'Deadlines, events and dates from posts',
  pins: 'Favorite posts and materials, once pinned',
  usage: 'Custom counters and reset times',
  projects: 'Progress and the next task for each project',
  work: 'GitHub activity and decisions from agents',
  github: 'Issues and pull requests linked in posts',
  materials: 'The latest items in your library',
  threads: 'Questions you’ve asked about posts',
  checklist: 'A checklist for today’s work',
  scratch: 'A private, synced notepad',
  timer: 'Focus sessions synced across devices',
  shorts: 'Play recent short videos',
  links: 'Open saved posts, briefs and more',
}
export function CustomizeDialog({ surface = 'dashboard', onClose }) {
  const { widgets, saveWidget, notify } = useOrbit()
  const [base, reset] = useState(widgets.layout)
  const [tab, pick] = useState(surface)
  const [layout, set] = useState(base.value)
  const { run, busy, error, setError } = useBusy()
  const visible = layout[tab],
    hidden = Object.keys(MODULES).filter((key) => !visible.includes(key))
  const stale = base.version !== widgets.layout.version
  const change = (items) => set({ ...layout, [tab]: items })
  const move = (index, delta) => {
    const copy = visible.slice()
    copy.splice(index + delta, 0, ...copy.splice(index, 1))
    change(copy)
  }
  const row = (key, i, active) => {
    const Icon = moduleIcons[key],
      title = MODULES[key]
    const toggle = () => change(active ? visible.filter((k) => k !== key) : [...visible, key])
    return (
      <div key={key} className={classes('custom-row', active && 'active')}>
        <button
          className="custom-label"
          type="button"
          onClick={toggle}
          aria-label={(active ? 'Hide ' : 'Show ') + title}
          aria-pressed={active}
        >
          <span>
            <Icon size={18} />
          </span>
          <div>
            <strong>{title}</strong>
            <small>{hints[key]}</small>
          </div>
        </button>
        {active && (
          <>
            <IconButton label={'Move ' + title + ' up'} disabled={i === 0} onClick={() => move(i, -1)}>
              <ChevronUp size={18} />
            </IconButton>
            <IconButton
              label={'Move ' + title + ' down'}
              disabled={i === visible.length - 1}
              onClick={() => move(i, 1)}
            >
              <ChevronDown size={18} />
            </IconButton>
          </>
        )}
        <IconButton
          label={(active ? 'Unpin ' : 'Pin ') + title}
          className="pin-module"
          aria-pressed={active}
          onClick={toggle}
        >
          {active ? <PinOff size={18} /> : <Pin size={18} />}
        </IconButton>
      </div>
    )
  }
  return (
    <Modal title="Customize modules" onClose={busy ? () => {} : onClose} className="customize-dialog">
      <div className="custom-tabs">
        <Tabs
          label="Customize page"
          value={tab}
          onPick={pick}
          items={[
            ['dashboard', 'Dashboard'],
            ['feed', 'Feed'],
          ]}
        />
      </div>
      <div className="custom-scroll" key={tab}>
        <label className="layout-picker">
          Starter layout
          <select
            disabled={busy}
            value={selectedLayout(tab, visible)}
            onChange={(event) => change(layouts[event.target.value][tab])}
          >
            <option value="" disabled>
              Custom
            </option>
            {Object.entries(layouts).map(([key, preset]) => (
              <option key={key} value={key}>
                {preset.title}
              </option>
            ))}
          </select>
        </label>
        <div className="custom-section">
          <h3>Pinned to {tab === 'feed' ? 'Feed' : 'Dashboard'}</h3>
          <button
            className="text-button"
            disabled={busy || JSON.stringify(visible) === JSON.stringify(base.value[tab])}
            onClick={() => change(base.value[tab])}
          >
            Undo changes
          </button>
        </div>
        {visible.map((key, i) => row(key, i, true))}
        {!visible.length && (
          <p className="hint">
            {tab === 'feed'
              ? 'Only posts will appear in your feed.'
              : 'Pin a module below to get started.'}
          </p>
        )}
        {hidden.length > 0 && (
          <>
            <div className="custom-section">
              <h3>Available modules</h3>
            </div>
            {hidden.map((key, i) => row(key, i, false))}
          </>
        )}
      </div>
      <div className="custom-actions">
        <ErrorLine text={error} />
        {stale ? (
          <button
            className="text-button"
            onClick={() => {
              reset(widgets.layout)
              set(widgets.layout.value)
              setError('')
            }}
          >
            Load latest layout
          </button>
        ) : (
          <span className="hint">Save to sync across devices.</span>
        )}
        <button
          className="button small primary"
          disabled={busy || stale}
          onClick={() =>
            run(async () => {
              if (JSON.stringify(layout) !== JSON.stringify(base.value))
                await saveWidget('layout', layout, base.version)
              notify('Dashboard and feed updated')
              onClose()
            })
          }
        >
          Save layout
        </button>
      </div>
    </Modal>
  )
}
export function Pinned() {
  const { posts } = useOrbit()
  const items = pinsOf(posts)
  if (!items.length) return null
  return (
    <section className="dash-block dash-pins">
      <div className="dash-section-head">
        <h2>
          <Pin size={18} />
          Pinned posts
        </h2>
        <a href="#library/pinned" className="text-button">
          View all ({items.length})
        </a>
      </div>
      {items.slice(0, 4).map((post) => (
        <MaterialRow post={post} dense key={post.id} pinned />
      ))}
    </section>
  )
}
function FocusSource({ source }) {
  const { work } = useOrbit()
  const track = work?.tracking?.[source.projectId]
  const entry =
    track?.repo === source.repo
      ? track.snapshot.items.find((i) => itemKey(i) === itemKey(source))
      : null
  const label = source.kind === 'commit' ? 'Commit ' + source.sha.slice(0, 7) : itemName(source)
  return (
    <a
      className="focus-source"
      href={githubItemURL(source.repo, source)}
      target="_blank"
      rel="noreferrer"
    >
      <Github size={14} />
      {label}
      {entry
        ? ' · ' +
          (attention(entry) || itemState(entry)) +
          ' · ' +
          (track.failure ? 'Last saved' : relative(track.observed))
        : ''}
      <ArrowUpRight size={14} />
    </a>
  )
}
export function FocusList() {
  const { widgets, saveWidget } = useOrbit()
  const { value: items, version } = widgets.checklist
  const { run, busy, error } = useBusy()
  const [title, setTitle] = useState(''),
    [edit, select] = useState(null)
  const box = useRef(null)
  const done = items.filter((t) => t.done).length
  const change = (list, after) =>
    run(async () => {
      await saveWidget('checklist', list, version)
      if (after) after()
    })
  const reset = () => {
    select(null)
    setTitle('')
  }
  return (
    <section className="dash-block focus-list">
      <div className="dash-section-head">
        <h2>
          <ListTodo size={20} />
          Focus list
        </h2>
        <span className="hint">
          {done}/{items.length} done
        </span>
      </div>
      <form
        className="quick-add-task"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim()) return
          if (edit && edit.version !== version) return
          change(
            edit
              ? items.map((t) => (t.id === edit.id ? { ...t, title: title.trim() } : t))
              : [...items, { id: crypto.randomUUID(), title: title.trim(), done: false }],
            reset,
          )
        }}
      >
        <input
          aria-label="Focus task"
          type="text"
          maxLength={240}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task"
          ref={box}
          disabled={busy}
        />
        {edit && (
          <IconButton label="Cancel focus edit" onClick={reset}>
            <X size={16} />
          </IconButton>
        )}
        <button
          type="submit"
          className="icon-btn"
          aria-label={edit ? 'Save focus task' : 'Add focus task'}
          disabled={busy || !title.trim() || !!(edit && edit.version !== version)}
        >
          {edit ? <Check size={19} /> : <Plus size={19} />}
        </button>
      </form>
      {edit && edit.version !== version && (
        <p className="hint">This list has changed. Cancel this edit to see the latest version.</p>
      )}
      <div className="focus-items">
        {items.map((t) => (
          <div
            key={t.id}
            className={classes('focus-item', t.done && 'is-complete', t.github && 'has-source')}
          >
            <label>
              <input
                type="checkbox"
                checked={t.done}
                disabled={busy || !!edit}
                onChange={() => change(items.map((a) => (a.id === t.id ? { ...a, done: !a.done } : a)))}
              />
              <span>{t.title}</span>
            </label>
            <IconButton
              label={'Edit ' + t.title}
              onClick={() => {
                select({ id: t.id, version })
                setTitle(t.title)
                box.current?.focus()
              }}
              disabled={busy || !!edit}
            >
              <Pencil size={15} />
            </IconButton>
            <IconButton
              label={'Remove ' + t.title}
              onClick={() => change(items.filter((a) => a.id !== t.id))}
              disabled={busy || !!edit}
            >
              <X size={17} />
            </IconButton>
            {t.github && <FocusSource source={t.github} />}
          </div>
        ))}
      </div>
      {done > 0 && (
        <button
          className="text-button"
          disabled={busy || !!edit}
          onClick={() => change(items.filter((t) => !t.done))}
        >
          Clear completed
        </button>
      )}
      <ErrorLine text={error} />
    </section>
  )
}

// Keep an in-progress local draft across route changes. No personal text is
// written to device storage. A stale draft never replaces another device's edit.
export function QuickNote() {
  const { widgets, saveWidget, draft, setDraft, notify, modal } = useOrbit()
  const current = widgets.scratch
  const { busy, error, run } = useBusy()
  const stale = draft && draft.version !== current.version
  const value = draft?.value ?? current.value
  return (
    <section className="dash-block scratch-pad">
      <div className="dash-section-head">
        <h2>
          <PencilLine size={19} />
          Quick note
        </h2>
        <span className="hint">
          {draft ? 'Unsaved' : current.updated ? 'Saved ' + relative(current.updated) : 'Private'}
        </span>
      </div>
      <textarea
        rows={4}
        placeholder="Write down an idea…"
        value={value}
        maxLength={6000}
        aria-label="Quick note"
        disabled={busy}
        onChange={(e) =>
          setDraft(
            e.target.value === current.value
              ? null
              : { value: e.target.value, version: draft?.version ?? current.version },
          )
        }
      />
      {stale && (
        <details open className="stale-note">
          <summary>Updated on another device</summary>
          <p>{current.value || 'Empty note'}</p>
          <button
            className="text-button"
            onClick={() => setDraft({ ...draft, version: current.version })}
          >
            Keep my draft for editing
          </button>
        </details>
      )}
      <ErrorLine text={error} />
      <div className="scratch-controls">
        {!draft && value && (
          <button
            className="text-button"
            onClick={() => modal({ type: 'material', incoming: sharedMaterial({ text: value }) })}
          >
            <LibraryBig size={15} />
            Copy to library
          </button>
        )}
        {draft && (
          <button className="text-button" disabled={busy} onClick={() => setDraft(null)}>
            {stale ? 'Use latest note' : 'Discard'}
          </button>
        )}
        <button
          className="button small primary"
          disabled={!draft || busy || !!stale}
          onClick={() =>
            run(async () => {
              await saveWidget('scratch', value, draft.version)
              setDraft(null)
              notify('Quick note saved')
            })
          }
        >
          <Check size={15} />
          Save note
        </button>
      </div>
    </section>
  )
}

const timerKey = 'orbit.focus.v1'
function readTimer() {
  try {
    const v = JSON.parse(window.localStorage.getItem(timerKey))
    if (
      v &&
      presets.includes(v.minutes) &&
      Number.isSafeInteger(v.remaining) &&
      v.remaining >= 0 &&
      v.remaining <= v.minutes * 60 &&
      Number.isSafeInteger(v.end) &&
      v.end >= 0 &&
      v.end <= Date.now() + v.minutes * 60000
    )
      return v
  } catch {}
  return resetTimer()
}
const TimerContext = React.createContext(null)
export function TimerProvider({ children }) {
  const { notify } = useOrbit()
  const timer = useFocusTimer(notify)
  return <TimerContext.Provider value={timer}>{children}</TimerContext.Provider>
}
function useFocusTimer(notify) {
  const { widgets, saveWidget } = useOrbit()
  const stored = widgets.timer
  const [timer, set] = useState(() => (stored.version ? timerView(stored.value) : readTimer()))
  const [tick, refresh] = useState(Date.now)
  const [busy, pending] = useState(false)
  const version = useRef(stored.version)
  const apply = (v) => {
    try {
      window.localStorage.setItem(timerKey, JSON.stringify(v))
    } catch {}
    set(v)
    refresh(Date.now())
  }
  useEffect(() => {
    if (stored.version > version.current) {
      version.current = stored.version
      apply(timerView(stored.value))
    }
  }, [stored.version])
  async function save(v) {
    if (busy) return
    pending(true)
    apply(v)
    try {
      const result = await saveWidget('timer', v, version.current)
      version.current = result.version
    } catch (err) {
      apply(timerView(stored.value))
      notify(err.message, true)
    } finally {
      pending(false)
    }
  }
  useEffect(() => {
    const sync = (e) => {
      if (e.key === timerKey && !busy) {
        set(readTimer())
        refresh(Date.now())
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [busy])
  useEffect(() => {
    if (!timer.end) return
    const update = () => {
      const time = Date.now()
      if (time >= timer.end) {
        apply({ ...timer, end: 0, remaining: 0 })
        notify('Focus session complete')
      } else refresh(time)
    }
    update()
    const interval = setInterval(update, 1000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [timer, notify])
  const left = timerView(timer, tick).remaining
  const clock =
    String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0')
  function toggle() {
    const next = focusAction(timer, timer.end ? 'pause' : left ? 'resume' : 'start')
    if (next) save(next)
  }
  return {
    minutes: timer.minutes,
    active: !!timer.end,
    busy,
    left,
    clock,
    toggle,
    reset: (minutes = timer.minutes) => save(resetTimer(minutes)),
  }
}
export function FocusTimer() {
  const focus = React.useContext(TimerContext)
  return (
    <section className="dash-block focus-timer">
      <div className="dash-section-head">
        <h2>
          <Timer size={20} />
          Focus timer
        </h2>
        <span className="hint">{focus.busy ? 'Syncing…' : 'Synced'}</span>
      </div>
      <div className="timer-presets">
        {presets.map((min) => (
          <button
            key={min}
            disabled={focus.active || focus.busy}
            onClick={() => focus.reset(min)}
            aria-pressed={focus.minutes === min}
          >
            {min} min
          </button>
        ))}
      </div>
      <div className="timer-face">
        <time role="timer" aria-label="Time remaining">
          {focus.clock}
        </time>
        <button className="button small primary" disabled={focus.busy} onClick={focus.toggle}>
          {focus.active ? <Pause size={15} /> : <Play size={15} />}
          {focus.active
            ? 'Pause'
            : focus.left === 0
              ? 'Restart'
              : focus.left === focus.minutes * 60
                ? 'Start'
                : 'Resume'}
        </button>
        <IconButton label="Reset timer" disabled={focus.busy} onClick={() => focus.reset()}>
          <RotateCcw size={17} />
        </IconButton>
      </div>
      <progress
        max={focus.minutes * 60}
        value={focus.minutes * 60 - focus.left}
        aria-label="Session progress"
      />
    </section>
  )
}
