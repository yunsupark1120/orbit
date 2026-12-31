import React, { useEffect, useId, useRef, useState } from 'react'
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Bookmark,
  Check,
  Inbox,
  ListPlus,
  Undo2,
} from 'lucide-react'
import {
  useOrbit,
  relative,
  typeName,
  Empty,
  Select,
  ErrorLine,
  Modal,
  Submit,
  useBusy,
} from './shared.jsx'

// Keep the last manual dismissal in place until the next one. A phone user
// can undo it without chasing a timed message or losing their reading position.
export function UnreadList({ posts, filtered, clear }) {
  const { openPost, modal, patch, cursor, olderError, go, dialogOpen } = useOrbit()
  const [author, setAuthor] = useState('')
  const [oldest, setOldest] = useState(false)
  const [last, setLast] = useState('')
  const list = useRef(null)
  const opened = useRef(null)
  const toggled = useRef(null)
  useEffect(() => {
    const id = toggled.current
    toggled.current = null
    if (!id || document.activeElement !== document.body) return
    const row = Array.from(list.current.querySelectorAll('li')).find((el) => el.dataset.post === id)
    row?.querySelector('button')?.focus({ preventScroll: true })
  }, [last])
  // An opened post normally leaves the unread list. Return keyboard users to
  // the next unread item when the reader closes, even if the list reordered.
  useEffect(() => {
    if (dialogOpen || !opened.current) return
    const { id, index } = opened.current
    opened.current = null
    if (document.activeElement !== document.body) return
    const buttons = Array.from(list.current.querySelectorAll('.inbox-open'))
    const next = buttons.find((b) => b.dataset.post === id) || buttons[index] || buttons.at(-1)
    const target =
      next || list.current.querySelector('.empty button') || list.current.querySelector('select')
    target?.focus()
  }, [dialogOpen])
  const authors = [...new Set(posts.map((p) => p.author))].sort((a, b) => a.localeCompare(b))
  const rows = posts
    .filter((p) => (!author || p.author === author) && (!p.viewed || p.id === last))
    .sort((a, b) => (oldest ? a.created - b.created : b.created - a.created))
  const remaining = rows.filter((p) => !p.viewed).length
  const limited = author || filtered
  const incomplete = cursor || olderError
  function navigate(e) {
    if (e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || !['ArrowDown', 'ArrowUp'].includes(e.key))
      return
    const row = e.target.closest('li')
    const adjacent = e.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling
    if (adjacent) {
      e.preventDefault()
      adjacent.querySelector('button')?.focus()
    }
  }
  return (
    <section ref={list} className="inbox-list" aria-label="Unread posts">
      <div className="inbox-tools">
        <Select
          aria-label="Filter by author"
          value={author}
          onChange={(e) => setAuthor(e.target.value)}
        >
          <option value="">All authors</option>
          {author && !authors.includes(author) && <option value={author}>{author}</option>}
          {authors.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <button
          onClick={() => setOldest(!oldest)}
          title={oldest ? 'Show newest first' : 'Show oldest first'}
        >
          {oldest ? <ArrowUpNarrowWide size={17} /> : <ArrowDownWideNarrow size={17} />}
          {oldest ? 'Oldest first' : 'Newest first'}
        </button>
      </div>
      <p className="inbox-status" role="status">
        {remaining} unread{limited ? ' in this view' : ''}
        {olderError ? ' · Older posts unavailable' : cursor ? ' · Loading older posts…' : ''}
      </p>
      <ul onKeyDown={navigate}>
        {rows.map((p) => (
          <UnreadRow
            key={p.id}
            post={p}
            open={(e) => {
              opened.current = {
                id: p.id,
                index: Array.from(list.current.querySelectorAll('.inbox-open')).indexOf(
                  e.currentTarget,
                ),
              }
              openPost(p)
            }}
            task={() => modal({ type: 'postTask', post: p })}
            toggleRead={async () => {
              await patch(p.id, { viewed: !p.viewed })
              toggled.current = p.id
              setLast(p.viewed ? '' : p.id)
            }}
          />
        ))}
      </ul>
      {!remaining && !incomplete && (
        <Empty
          icon={Inbox}
          title={limited ? 'No unread posts match' : 'You’re caught up'}
          action={
            <button
              className="button"
              onClick={() => {
                if (!limited) go('feed/latest')
                else {
                  setAuthor('')
                  clear()
                }
              }}
            >
              {limited ? 'Clear filters' : 'See latest posts'}
            </button>
          }
        />
      )}
    </section>
  )
}

function UnreadRow({ post: p, open, task, toggleRead }) {
  const { patch } = useOrbit()
  const { run, busy, error } = useBusy()
  const description = useId()
  const preview = p.summary || p.body || p.cards[0]?.text
  const toggle = () => run(toggleRead)
  return (
    <li data-post={p.id}>
      {p.viewed ? (
        <div className="inbox-undo">
          <span role="status">Read · {p.title}</span>
          <button aria-disabled={busy} onClick={toggle}>
            <Undo2 size={16} /> Undo
          </button>
        </div>
      ) : (
        <>
          <button
            className="inbox-open"
            data-post={p.id}
            onClick={open}
            aria-label={'Open ' + p.title}
            aria-describedby={
              description + (preview && preview !== p.title ? ' ' + description + '-summary' : '')
            }
          >
            <span id={description} className="inbox-byline">
              <strong>{p.author}</strong>
              <span>{typeName[p.kind]}</span>
              <time dateTime={new Date(p.created).toISOString()}>{relative(p.created)}</time>
            </span>
            <span className="inbox-title">{p.title}</span>
            {preview && preview !== p.title && (
              <span id={description + '-summary'} className="inbox-preview">
                {preview}
              </span>
            )}
          </button>
          <div className="inbox-actions">
            <button aria-disabled={busy} onClick={toggle}>
              <Check size={17} /> Mark read
            </button>
            <button
              aria-pressed={!!p.saved}
              aria-disabled={busy}
              onClick={() => run(() => patch(p.id, { saved: !p.saved }))}
            >
              <Bookmark size={16} fill={p.saved ? 'currentColor' : 'none'} />
              {p.saved ? 'Saved' : 'Save'}
            </button>
            <button onClick={task}>
              <ListPlus size={18} /> Add task
            </button>
          </div>
        </>
      )}
      <ErrorLine text={error} />
    </li>
  )
}

export function PostTaskDialog({ post, onClose }) {
  const { projects, saveProject, notify } = useOrbit()
  const { run, busy, error, setError } = useBusy()
  const active = projects.filter((p) => !p.archived)
  const linked = active.find((p) => p.links.includes(post.id))
  const [id, setId] = useState(linked?.id || (active.length === 1 ? active[0].id : ''))
  const [title, setTitle] = useState(post.title)
  const [name, setName] = useState('')
  const project = active.find((p) => p.id === id)
  const creating = id === '@new' || !active.length
  const duplicate = project?.tasks.some((t) => !t.done && t.title.trim() === title.trim())
  const canSubmit = title.trim() && !duplicate && (creating ? name.trim() : project)
  function submit(e) {
    e.preventDefault()
    if (!canSubmit) return
    run(async () => {
      const target = creating ? { title: name.trim(), tasks: [], links: [] } : project
      // A single version-checked project write keeps the task and its source together.
      const saved = await saveProject({
        ...target,
        tasks: [...target.tasks, { title: title.trim(), done: false }],
        links: target.links.includes(post.id) ? target.links : [post.id, ...target.links],
      })
      onClose()
      notify('Task added to ' + saved.title)
    })
  }
  return (
    <Modal title="Add task" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label>
          Task
          <input
            required
            maxLength={240}
            data-autofocus
            value={title}
            onChange={(e) => {
              setTitle(e.target.value)
              setError('')
            }}
          />
        </label>
        {!!active.length && (
          <label>
            Project
            <Select
              value={project || creating ? id : ''}
              onChange={(e) => {
                setId(e.target.value)
                setError('')
              }}
            >
              <option value="" disabled>
                Choose a project
              </option>
              {active.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
              <option value="@new">Create a project…</option>
            </Select>
          </label>
        )}
        {creating && (
          <label>
            New project name
            <input required maxLength={74} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <p className="hint task-source">Linked post · {post.title}</p>
        <ErrorLine text={duplicate ? 'An open task already has this name.' : error} />
        <div className="form-foot">
          <Submit busy={busy} disabled={!canSubmit}>
            Add task
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
