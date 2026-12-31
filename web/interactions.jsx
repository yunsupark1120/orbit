import { Reflection } from './dialogs.jsx'
import React, {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CircleAlert,
  Folder,
  FolderPlus,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Trash2,
  X,
} from 'lucide-react'
import {
  Avatar,
  IconButton,
  Modal,
  useOrbit,
  useBusy,
  ErrorLine,
  classes,
  backdrop,
} from './shared.jsx'
import { Messages } from './messages.jsx'

const Context = createContext(null)
export const useInteractions = () => useContext(Context)
export const commentable = (p) => p.author !== 'You' && !p.library && !p.archived

function Grip({ onClose }) {
  const start = useRef(null)
  return (
    <div
      className="sheet-grip"
      aria-hidden="true"
      onPointerDown={(e) => {
        start.current = e.clientY
        e.currentTarget.setPointerCapture?.(e.pointerId)
      }}
      onPointerCancel={() => {
        start.current = null
      }}
      onPointerUp={(e) => {
        if (start.current !== null && e.clientY - start.current > 55) onClose()
        start.current = null
      }}
    >
      <i />
    </div>
  )
}
function CoverTile({ post }) {
  const src = post && backdrop(post)
  return (
    <span className={classes('save-cover', post?.cover)}>
      {src ? (
        <img alt="" loading="lazy" src={src} />
      ) : post ? (
        <b>{post.title?.slice(0, 1)}</b>
      ) : (
        <Folder size={20} />
      )}
    </span>
  )
}
function SaveFeedback({ notice, dismiss, open, undo }) {
  const { post, error, saved } = notice
  const { go } = useOrbit()
  const parent = [...document.querySelectorAll('dialog[open]')].at(-1)
  return createPortal(
    <div className={classes('save-feedback', parent && 'in-dialog')} role="status">
      {error ? <CircleAlert size={21} /> : <CoverTile post={post} />}
      <div>
        <strong>{error ? 'Couldn’t update Saved' : saved ? 'Saved' : 'Removed from Saved'}</strong>
        {error ? (
          <span>{error}</span>
        ) : (
          saved && (
            <button
              type="button"
              className="to-library"
              onClick={() => {
                dismiss()
                go('library/saved')
              }}
            >
              View saved
            </button>
          )
        )}
      </div>
      {!error && saved && (
        <button type="button" onClick={() => open({ type: 'pick', id: post.id })}>
          Change
        </button>
      )}
      {!error && (
        <button
          type="button"
          aria-label={saved ? 'Undo save' : 'Undo bookmark removal'}
          onClick={() => undo(notice)}
        >
          Undo
        </button>
      )}
      {error && (
        <IconButton label="Dismiss" onClick={dismiss}>
          <X size={18} />
        </IconButton>
      )}
    </div>,
    parent || document.body,
  )
}
export function InteractionProvider({ children, onComments }) {
  const { posts, bookmarks, mutate, patch, update, page, param, dialogOpen } = useOrbit()
  const [sheet, setSheet] = useState(null)
  const [notice, setNotice] = useState(null)
  const [pending, setPending] = useState({})
  const locked = useRef(new Set())
  const lastNotice = useRef(0)
  const groups = bookmarks?.groups || []
  const { index, byGroup } = useMemo(() => {
    const index = new Map((bookmarks?.items || []).map((v) => [v.id, v]))
    const byGroup = new Map()
    for (const p of posts) {
      if (p.archived || !p.saved) continue
      for (const key of index.get(p.id)?.groups || []) {
        if (!byGroup.has(key)) byGroup.set(key, [])
        byGroup.get(key).push(p)
      }
    }
    return { index, byGroup }
  }, [posts, bookmarks])
  const open = (next) => {
    setNotice(null)
    if (!sheet && window.history?.pushState) {
      const token = crypto.randomUUID()
      window.history.pushState({ ...window.history.state, orbitSheet: token }, '', location.href)
      next = { ...next, token }
    }
    setSheet(next)
  }
  const commentsOpen = sheet?.type === 'comments' && !sheet.reflect
  useEffect(() => {
    onComments?.(commentsOpen)
  }, [commentsOpen, onComments])
  const inbox = () => {
    // Reuse the sheet history entry so Back returns to the original screen once.
    const { orbitSheet, ...rest } = window.history.state || {}
    setSheet(null)
    window.history.replaceState(rest, '', '#messages/comments')
    window.dispatchEvent(new Event('hashchange'))
  }
  const close = () => {
    setSheet(null)
    if (sheet?.token && window.history?.state?.orbitSheet === sheet.token) window.history.back()
  }
  useEffect(() => {
    const pop = () => {
      setSheet(null)
      setNotice(null)
    }
    window.addEventListener('popstate', pop)
    return () => window.removeEventListener('popstate', pop)
  }, [])
  useLayoutEffect(() => {
    lastNotice.current++
    setSheet(null)
    setNotice(null)
  }, [page, param, dialogOpen])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), notice.error ? 9000 : 6000)
    return () => clearTimeout(t)
  }, [notice])
  useEffect(() => {
    // Keep only the current action visible when someone marks an item read
    // immediately after saving it, including while the first request is pending.
    const moveOn = (e) => {
      if (!e.target.closest?.('a,button') || e.target.closest('.save-feedback,.save-button')) return
      lastNotice.current++
      setNotice((current) => (current?.error ? current : null))
    }
    document.addEventListener('click', moveOn, true)
    return () => document.removeEventListener('click', moveOn, true)
  }, [])
  const command = async (data) => {
    const result = await mutate('/api/bookmarks', { data })
    update(result)
    return result
  }
  const save = async (post, desired = !post.saved, restore = null) => {
    if (locked.current.has(post.id)) return
    const position = ++lastNotice.current
    locked.current.add(post.id)
    const previous = index.get(post.id) || { groups: [], at: 0 }
    setPending((state) => ({ ...state, [post.id]: desired }))
    setNotice(null)
    try {
      if (restore)
        await command({ action: 'restore', id: post.id, groups: restore.groups, at: restore.at })
      else await patch(post.id, { saved: desired })
      if (position === lastNotice.current) setNotice({ post, saved: desired, previous })
    } catch (e) {
      setNotice({ post, error: e.message })
    } finally {
      locked.current.delete(post.id)
      setPending((state) => {
        const next = { ...state }
        delete next[post.id]
        return next
      })
    }
  }
  const state = { groups, index, byGroup, save, pending, command, open, close, sheet }
  return (
    <Context.Provider value={state}>
      {children}
      {notice && !sheet && (
        <SaveFeedback
          notice={notice}
          open={open}
          dismiss={() => setNotice(null)}
          undo={(n) => save(n.post, !n.saved, n.saved ? null : n.previous)}
        />
      )}
      {sheet?.reflect ? (
        <Reflection
          post={posts.find((p) => p.id === sheet.id) || sheet.reflect}
          onClose={() => setSheet({ ...sheet, reflect: null })}
        />
      ) : (
        sheet && (
          <Modal
            aria={sheet.type === 'comments' ? 'Comments' : 'Saved collections'}
            onClose={close}
            className={'action-sheet sheet-' + sheet.type}
          >
            <Grip onClose={close} />
            {sheet.type === 'comments' ? (
              <Messages
                postId={sheet.id}
                compose={sheet.compose}
                onDismiss={close}
                onInbox={inbox}
                onReflect={(post) => setSheet({ ...sheet, reflect: post })}
              />
            ) : (
              <CollectionDialog key={sheet.type + (sheet.id || '')} sheet={sheet} />
            )}
          </Modal>
        )
      )}
    </Context.Provider>
  )
}

export function SaveButton({
  post: p,
  format = 'icon',
  label = 'Save post',
  className = '',
  disabled = false,
}) {
  const { save, open, pending } = useInteractions()
  const waiting = Object.hasOwn(pending, p.id)
  const saved = waiting ? pending[p.id] : !!p.saved
  const icon = format === 'icon'
  const held = useRef(false)
  const timer = useRef(null)
  const origin = useRef(null)
  const cancel = () => clearTimeout(timer.current)
  useEffect(() => cancel, [])
  const choose = () => {
    cancel()
    held.current = true
    open({ type: 'pick', id: p.id })
  }
  const title = icon ? (saved ? 'Remove bookmark' : label) : saved ? 'Saved' : 'Save'
  return (
    <button
      type="button"
      className={classes('save-button', icon && 'icon-btn', className, saved && 'marked')}
      aria-label={title}
      aria-pressed={saved}
      title={title + ' · Hold to choose a collection'}
      disabled={disabled || waiting}
      aria-busy={waiting}
      onPointerDown={(e) => {
        held.current = false
        cancel()
        if (e.button !== 0 || e.isPrimary === false) return
        origin.current = [e.clientX, e.clientY]
        timer.current = setTimeout(choose, 480)
      }}
      onPointerMove={(e) => {
        if (
          origin.current &&
          Math.hypot(e.clientX - origin.current[0], e.clientY - origin.current[1]) > 10
        )
          cancel()
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onPointerLeave={cancel}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!held.current) choose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'F10' && e.shiftKey) {
          e.preventDefault()
          choose()
        }
      }}
      onClick={(e) => {
        cancel()
        if (held.current && e.detail !== 0) {
          held.current = false
          return
        }
        held.current = false
        save(p)
      }}
    >
      <Bookmark size={icon ? 23 : 17} fill={saved ? 'currentColor' : 'none'} />
      {!icon && title}
    </button>
  )
}
export function CommentButton({ post }) {
  const { open } = useInteractions()
  const { postActivity } = useOrbit()
  const activity = postActivity?.[post.id]
  return (
    <button
      type="button"
      className={classes('icon-btn comment-action', activity?.unread && 'unread-comment')}
      aria-label="Comments"
      aria-description={
        activity?.total
          ? activity.total + ' comments' + (activity.unread ? ', ' + activity.unread + ' unread' : '')
          : undefined
      }
      title="Comments"
      onClick={() => open({ type: 'comments', id: post.id })}
    >
      <MessageCircle size={23} />
      {activity?.total > 0 && <span>{activity.total}</span>}
    </button>
  )
}
export function CommentPreview({ post, video = false }) {
  const { postActivity } = useOrbit()
  const { open } = useInteractions()
  if (!commentable(post)) return null
  const info = postActivity?.[post.id]
  const count = info?.total || 0
  return (
    <button
      type="button"
      className={classes('comment-preview', video && 'video-comments')}
      onClick={() => open({ type: 'comments', id: post.id, compose: !count })}
    >
      {video ? (
        <strong>Comments{count > 0 && <span>{count}</span>}</strong>
      ) : (
        count > 0 && (
          <span className="view-comments">
            {count === 1 ? 'View comment' : 'View all ' + count + ' comments'}
            {info.unread > 0 && <b>New</b>}
          </span>
        )
      )}
      {count > 0 ? (
        <span className="comment-excerpt">
          <Avatar author={info.name} />
          <span>
            <strong>{info.name}</strong> {info.preview}
          </span>
        </span>
      ) : (
        <span className="comment-excerpt">
          <Avatar author="You" />
          <span>Add a comment…</span>
        </span>
      )}
    </button>
  )
}

function CollectionDialog({ sheet }) {
  const { groups, index, byGroup, command, close } = useInteractions()
  const { posts } = useOrbit()
  const p = sheet.type === 'pick' ? posts.find((x) => x.id === sheet.id) : null
  const [groupId, setGroup] = useState(sheet.id)
  const group = groups.find((g) => g.id === groupId)
  const [query, find] = useState('')
  const { busy, run, error, setError } = useBusy()
  const [mode, change] = useState(sheet.type)
  const [name, setName] = useState(group?.title || '')
  const [created, setId] = useState(() => crypto.randomUUID())
  const [confirmation, confirm] = useState(false)
  const input = useRef(null)
  const editing = mode === 'create' || mode === 'edit'
  useLayoutEffect(() => {
    if (editing) input.current?.focus()
  }, [editing])
  const launch = () => {
    setName('')
    setError('')
    setId(crypto.randomUUID())
    change('create')
  }
  const submit = (e) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    run(async () => {
      await command(
        mode === 'edit'
          ? { action: 'rename', id: sheet.id, title: name }
          : { action: 'create', id: created, postId: p?.id, title: name },
      )
      if (p) change('pick')
      else if (mode === 'create' && all.length) {
        setGroup(created)
        change('manage')
      } else close()
    })
  }
  const all = posts.filter((p) => p.saved && !p.archived)
  const membership = index.get(p?.id)?.groups || []
  if (mode === 'manage') {
    const visible = all
      .filter((post) =>
        [post.title, post.topic, post.author]
          .join(' ')
          .toLocaleLowerCase()
          .includes(query.trim().toLocaleLowerCase()),
      )
      .sort((a, b) => (index.get(b.id)?.at || 0) - (index.get(a.id)?.at || 0))
    return (
      <section className="collection-dialog">
        <header>
          <h2>Choose bookmarks</h2>
          <IconButton label="Close" onClick={close}>
            <X size={21} />
          </IconButton>
        </header>
        {group ? (
          <>
            <div className="collection-search">
              <strong>
                {group.title} · {byGroup.get(group.id)?.length || 0}
              </strong>
              {all.length > 0 && (
                <input
                  aria-label="Search saved posts"
                  type="search"
                  value={query}
                  onChange={(e) => find(e.target.value)}
                  placeholder="Search saved posts"
                />
              )}
            </div>
            <ErrorLine text={error} />
            <div className="collection-list">
              {visible.map((post) => {
                const selected = index.get(post.id)?.groups.includes(group.id) || false
                return (
                  <button
                    key={post.id}
                    type="button"
                    className="collection-choice"
                    aria-pressed={selected}
                    disabled={busy}
                    onClick={() =>
                      run(() =>
                        command({
                          action: 'membership',
                          id: group.id,
                          postId: post.id,
                          add: !selected,
                        }),
                      )
                    }
                  >
                    <CoverTile post={post} />
                    <span>
                      {post.title}
                      <small>{post.author}</small>
                    </span>
                    <i>{selected && <Check size={16} />}</i>
                  </button>
                )
              })}
              {!visible.length && (
                <p className="hint">
                  {all.length ? 'No matching bookmarks.' : 'Save a post, then add it here.'}
                </p>
              )}
            </div>
          </>
        ) : (
          <p className="hint">This collection is no longer available.</p>
        )}
        <button className="button primary done-collections" disabled={busy} onClick={close}>
          Done
        </button>
      </section>
    )
  }
  return (
    <section className="collection-dialog">
      <header>
        <h2>
          {mode === 'edit'
            ? 'Edit collection'
            : mode === 'create'
              ? 'New collection'
              : 'Save to collection'}
        </h2>
        <IconButton label="Close" onClick={close}>
          <X size={21} />
        </IconButton>
      </header>
      <ErrorLine text={error} />
      {editing ? (
        <form onSubmit={submit}>
          <label>
            Collection name
            <input
              ref={input}
              placeholder="e.g. Read later"
              maxLength={52}
              value={name}
              disabled={busy}
              onChange={(e) => {
                setName(e.target.value)
                setError('')
              }}
            />
          </label>
          <div className="collection-choices">
            <button
              className="button"
              type="button"
              disabled={busy}
              onClick={() => (p ? change('pick') : close())}
            >
              Cancel
            </button>
            <button className="button primary" disabled={busy || !name.trim()}>
              {mode === 'edit' ? 'Save changes' : 'Create'}
            </button>
          </div>
          {mode === 'edit' &&
            (confirmation ? (
              <div className="collection-confirm">
                <p>Delete this collection? Its posts will stay in All bookmarks.</p>
                <button
                  type="button"
                  className="text-button danger"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await command({ action: 'delete', id: sheet.id })
                      close()
                    })
                  }
                >
                  Confirm deletion
                </button>
                <button
                  type="button"
                  className="text-button"
                  disabled={busy}
                  onClick={() => confirm(false)}
                >
                  Keep collection
                </button>
              </div>
            ) : (
              <button type="button" className="text-button danger" onClick={() => confirm(true)}>
                <Trash2 size={17} /> Delete collection
              </button>
            ))}
        </form>
      ) : p ? (
        <>
          <button className="collection-choice new" disabled={busy} onClick={launch}>
            <span>
              <Plus size={22} />
            </span>
            New collection
          </button>
          <div className="collection-list">
            <div className="collection-choice all">
              <CoverTile post={all[0] || p} />
              <span>
                All bookmarks
                <small>
                  {p.saved ? 'Saved in your library' : 'Choose a collection to save this post'}
                </small>
              </span>
              {p.saved && <BookmarkCheck size={22} />}
            </div>
            {groups.map((g) => {
              const selected = membership.includes(g.id)
              const items = byGroup.get(g.id) || []
              return (
                <button
                  type="button"
                  key={g.id}
                  className="collection-choice"
                  disabled={busy}
                  aria-pressed={selected}
                  aria-label={g.title}
                  onClick={() =>
                    run(() => command({ action: 'membership', id: g.id, add: !selected, postId: p.id }))
                  }
                >
                  <CoverTile post={items[0]} />
                  <span>
                    {g.title}
                    <small>
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </small>
                  </span>
                  <i>{selected && <Check size={16} />}</i>
                </button>
              )
            })}
          </div>
          <button className="button primary done-collections" disabled={busy} onClick={close}>
            Done
          </button>
        </>
      ) : (
        <p>The post is unavailable.</p>
      )}
    </section>
  )
}
export function CollectionShelf({ active, onPick }) {
  const { groups, byGroup, open } = useInteractions()
  const selected = groups.find((g) => g.id === active)
  return (
    <section className="collection-shelf" aria-label="Saved collections">
      <div>
        <strong>{selected?.title || 'Collections'}</strong>
        {selected && (
          <button className="text-button" onClick={() => onPick('')}>
            All bookmarks
          </button>
        )}
        {selected && (
          <IconButton
            label="Choose bookmarks"
            onClick={() => open({ type: 'manage', id: selected.id })}
          >
            <Plus size={20} />
          </IconButton>
        )}
        {selected ? (
          <IconButton label="Edit collection" onClick={() => open({ type: 'edit', id: selected.id })}>
            <MoreHorizontal size={20} />
          </IconButton>
        ) : (
          <button type="button" className="text-button" onClick={() => open({ type: 'create' })}>
            <FolderPlus size={17} />
            New collection
          </button>
        )}
      </div>
      {groups.length > 0 && (
        <div className="collection-strip">
          {groups.map((g) => {
            const items = byGroup.get(g.id) || []
            return (
              <button
                type="button"
                key={g.id}
                aria-label={g.title}
                aria-pressed={g.id === active}
                onClick={() => onPick(g.id === active ? '' : g.id)}
              >
                <CoverTile post={items[0]} />
                <span>
                  {g.title}
                  <small>{items.length}</small>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
