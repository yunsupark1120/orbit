import { profile, localDay } from '../common/profile.js'
import { githubRefs } from '../common/context.js'
import { statusForRef, statusLine } from '../common/work.js'
import React, { createContext, useContext, useRef, useEffect, useLayoutEffect, useState } from 'react'
import {
  X,
  Layers3,
  Orbit,
  Code2,
  BookOpen,
  Target,
  Lightbulb,
  FlaskConical,
  Play,
  ChevronDown,
  BookOpenText,
  LoaderCircle,
} from 'lucide-react'
export const Context = createContext(null)
export const useOrbit = () => useContext(Context)
export const topicColors = {
  Learning: '#4b90eb',
  Reading: '#379e88',
  Ideas: '#7756ef',
  Projects: '#db713a',
  Notes: '#6974d7',
}
export function hue(topic = '') {
  let n = 0
  for (const ch of topic) n = (n * 13 + ch.codePointAt(0)) % 359
  return Object.hasOwn(topicColors, topic) ? topicColors[topic] : 'hsl(' + n + ' 60% 54%)'
}
export const projectIcons = {
  orbit: Orbit,
  layers: Layers3,
  code: Code2,
  book: BookOpen,
  target: Target,
  idea: Lightbulb,
  flask: FlaskConical,
}
export const palettes = ['violet', 'orange', 'blue', 'green', 'rose', 'sky']
export const looks = ['dawn', 'violet', 'agent', 'steps', 'glass', 'tangerine', 'sea', 'ink']
export const typeName = { note: 'Note', video: 'Video', short: 'Short', briefing: 'Daily brief' }
export const mediaPath = (id) => '/media/' + id
export const backdrop = (p) =>
  p.coverId
    ? mediaPath(p.coverId)
    : ['dawn', 'steps', 'glass', 'agent'].includes(p.cover)
      ? '/covers/' + p.cover + '.svg'
      : null
export function clock(total) {
  if (Number.isFinite(total) && total >= 3600)
    return Math.floor(total / 3600) + ':' + clock(total % 3600).padStart(5, '0')
  return isFinite(total) && total >= 0
    ? Math.floor(total / 60) + ':' + ('0' + Math.floor(total % 60)).slice(-2)
    : '0:00'
}
export function relative(ts) {
  const sec = Math.max(0, (Date.now() - ts) / 1000)
  if (sec < 60) return 'Just now'
  if (sec < 3600) return Math.floor(sec / 60) + 'm'
  if (sec < 86400) return Math.floor(sec / 3600) + 'h'
  if (sec < 604800) return Math.floor(sec / 86400) + 'd'
  return new Date(ts).toLocaleDateString('en-US', {
    timeZone: profile.timeZone,
    month: 'short',
    day: 'numeric',
    ...(localDay(ts).slice(0, 4) !== localDay().slice(0, 4) ? { year: 'numeric' } : {}),
  })
}
export function edition(day, year = false) {
  const d = new Date(day + 'T12:00:00')
  return isNaN(+d)
    ? 'Daily brief'
    : d.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        ...(year ? { year: 'numeric' } : {}),
      })
}
export function allText(p) {
  return [
    p.title,
    p.author,
    p.topic,
    p.body,
    p.summary,
    p.memo,
    p.date,
    p.fileName,
    ...(p.cards || []).flatMap((c) => [c.title, c.text]),
    ...(p.sources || []),
  ]
    .join(' ')
    .toLocaleLowerCase()
}
export const classes = (...args) => args.filter(Boolean).join(' ')
export const tasksDone = (p) => p.tasks.filter((t) => t.done).length
export const progress = (p) => Math.round((tasksDone(p) / (p.tasks.length || 1)) * 100)
export async function api(path, { data, method, file } = {}) {
  const response = await fetch(path, {
    method: method || (data || file ? 'POST' : 'GET'),
    headers: file
      ? { 'Content-Type': file.type }
      : data
        ? {
            'Content-Type': 'application/json',
          }
        : {},
    body: file || (data ? JSON.stringify(data) : undefined),
    cache: 'no-store',
  })
  if (response.status === 401) location.replace('/')
  const json = await response.json().catch(() => null)
  if (!response.ok || !json)
    throw Object.assign(
      new Error(json?.error || 'Couldn’t connect to Orbit. Check your connection and sign in again.'),
      { status: response.status },
    )
  return json
}
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;left:-1000px;top:0;'
    ;(document.querySelector('dialog[open]') || document.body).appendChild(ta)
    ta.focus()
    ta.select()
    try {
      if (!document.execCommand?.('copy')) throw new Error('Select and copy the text manually.')
    } finally {
      ta.remove()
    }
  }
}
export function Brand({ compact = false }) {
  return (
    <a
      className={'brand' + (profile.name.length > 7 ? ' long-name' : '')}
      title={profile.name}
      href="#dashboard"
      aria-label={profile.name + ' home'}
    >
      <img src="/icon.svg" alt="" width={compact ? 32 : 40} height={compact ? 32 : 40} />
      <span>{profile.name}</span>
    </a>
  )
}
export function IconButton({ label, children, className, ...props }) {
  return (
    <button
      type="button"
      className={classes('icon-btn', className)}
      title={label}
      aria-label={label}
      {...props}
    >
      {children}
    </button>
  )
}
export function ProjectIcon({ project: p }) {
  const Icon = projectIcons[p.icon] || Target
  return (
    <span className={'project-icon ' + p.color}>
      <Icon strokeWidth={1.85} size={22} />
    </span>
  )
}
export function ProjectBar({ project: p }) {
  if (!p.tasks.length) return null
  return (
    <span
      className={'project-bar ' + p.color}
      aria-label={progress(p) + '% complete'}
      role="progressbar"
      aria-valuenow={progress(p)}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <span style={{ width: progress(p) + '%' }} />
    </span>
  )
}
export function TopicMark({ topic }) {
  return <i className="topic-mark" style={{ '--tone': hue(topic) }} />
}
export function Avatar({ author }) {
  const owner = author === 'You'
  return (
    <span aria-hidden className={'avatar ' + (owner ? 'owner-avatar' : 'agent-avatar')}>
      {owner ? (
        <img src="/covers/dawn.svg" alt="" />
      ) : (
        <span>{Array.from(author || 'A')[0].toLocaleUpperCase()}</span>
      )}
    </span>
  )
}
export function SourceList({ sources }) {
  const { work, projects } = useOrbit()
  const tracks = Object.values(work?.tracking || {}).filter((t) =>
    projects.some((p) => p.id === t.projectId && !p.archived),
  )
  if (!sources?.length) return null
  return (
    <section className="sources">
      <h4>Sources</h4>
      {sources.map((s, i) => {
        let u = new URL(s)
        const ref = githubRefs({ sources: [s] })[0]
        const status = statusForRef(tracks, ref)
        return (
          <a href={s} target="_blank" rel="noreferrer noopener" title={s} key={i}>
            <BookOpenText size={17} />
            <span>
              {u.hostname.replace(/^www\./, '')}
              <small>{decodePath(u.pathname)}</small>
              {status && <small className="source-status">{statusLine(status)}</small>}
            </span>
          </a>
        )
      })}
    </section>
  )
}
function decodePath(path) {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}
export function Submit({ busy, children, disabled, className = '' }) {
  return (
    <button disabled={busy || disabled} type="submit" className={'button primary ' + className}>
      {busy && <LoaderCircle className="spinning" size={18} />}
      {children}
    </button>
  )
}
export function Select({ children, ...props }) {
  return (
    <span className="select">
      <select {...props}>{children}</select>
      <ChevronDown size={16} />
    </span>
  )
}
export function Empty({ icon: Icon = BookOpen, title, children, action }) {
  return (
    <div className="empty">
      <span className="empty-icon">
        <Icon size={29} />
      </span>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  )
}
export function Tabs({ items, value, onPick, label = 'Section', className = '' }) {
  return (
    <div className={'tabs ' + className} aria-label={label}>
      {items.map(([v, t]) => (
        <button
          key={v}
          type="button"
          className={v === value ? 'active' : ''}
          aria-pressed={v === value}
          onClick={() => onPick(v)}
        >
          {t}
        </button>
      ))}
    </div>
  )
}
// Nested sheets and readers can close together on a route change.
let openDialogs = 0,
  previousOverflow = ''
export function Modal({ title, children, onClose, className = '', headerAction, aria, titleIcon }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    const d = ref.current
    d.showModal()
    if (openDialogs++ === 0) previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const focus = d.querySelector('[data-autofocus]')
    if (focus) focus.focus()
    return () => {
      if (d.open) d.close()
      if (--openDialogs === 0) document.body.style.overflow = previousOverflow
    }
  }, [])
  const backdropDown = useRef(false)
  return (
    <dialog
      aria-label={aria || title}
      ref={ref}
      className={'modal ' + className}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        backdropDown.current = e.target === ref.current
      }}
      onClick={(e) => {
        if (e.target === ref.current && backdropDown.current) onClose()
      }}
    >
      <div className="dialog-card">
        {title && (
          <div className="dialog-header">
            <h2>
              {titleIcon}
              {title}
            </h2>
            {headerAction}
            <IconButton label="Close" onClick={onClose}>
              <X size={22} />
            </IconButton>
          </div>
        )}
        {children}
      </div>
    </dialog>
  )
}
export function Popup({ close, children, className = '' }) {
  const ref = useRef()
  useEffect(() => {
    const outside = (e) => {
      if (!ref.current?.parentElement?.contains(e.target)) close()
    }
    const esc = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        close()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', esc, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', esc, true)
    }
  }, [close])
  return (
    <div className={'popup ' + className} ref={ref}>
      {children}
    </div>
  )
}
export function useBusy() {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    live = useRef(false)
  const run = async (fn) => {
    if (live.current) return
    live.current = true
    setBusy(true)
    setError('')
    try {
      await fn()
    } catch (e) {
      setError(e.message || 'Please try again.')
    } finally {
      live.current = false
      setBusy(false)
    }
  }
  return { run, busy, error, setError }
}
export function ErrorLine({ text }) {
  return text ? (
    <p role="alert" className="error-line">
      {text}
    </p>
  ) : null
}
export function MiniPost({ post: p, onPick, children }) {
  const { openPost } = useOrbit()
  const img = backdrop(p)
  return (
    <div className="mini-row">
      <button className="mini-post" onClick={() => (onPick ? onPick(p) : openPost(p))}>
        <span className={'mini-pic ' + p.cover}>
          {img && <img src={img} alt="" />}
          {p.kind === 'short' && !p.removedAt && <Play size={18} fill="white" color="white" />}
        </span>
        <span>
          <strong>{p.title}</strong>
          <small>
            {p.kind === 'briefing' ? edition(p.date, true) : [typeName[p.kind], p.topic].join(' · ')}
            {p.archived ? ' · Archived' : ''}
          </small>
        </span>
      </button>
      {children}
    </div>
  )
}
export function SectionHead({ name, children }) {
  return (
    <div className="section-head">
      <h1>{name}</h1>
      {children}
    </div>
  )
}
