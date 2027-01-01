import { Delivery, isSync } from './delivery.jsx'
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Users,
  MessageCircle,
  MessagesSquare,
  NotebookPen,
  Check,
  RefreshCw,
  Copy,
  Inbox,
  X,
  Clock,
  CircleCheck,
  Reply,
  LockKeyhole,
  AtSign,
  ChevronRight,
} from 'lucide-react'
import {
  api,
  useOrbit,
  Avatar,
  useBusy,
  IconButton,
  Select,
  ErrorLine,
  Empty,
  copy,
  relative,
  classes,
} from './shared.jsx'

const call = (action, payload = {}) => api('/api/discussions', { data: { action, ...payload } })
const stamp = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const clock = (t) => new Date(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const short = (s, n = 120) => (s.length > n ? s.slice(0, n - 1) + '…' : s)
const targetName = (people, id) => {
  const member = people.find((m) => m.id === id)
  if (!member) return 'Former member'
  return (
    member.name +
    (people.filter((x) => x.name === member.name).length > 1 ? ' · ' + member.id.slice(0, 6) : '')
  )
}
function Badge({ count }) {
  return count > 0 ? <b className="msg-count">{count > 99 ? '99+' : count}</b> : null
}
export function MessageLink({ mobile = false }) {
  const { discussionCounts, go, page } = useOrbit()
  const count = (discussionCounts?.room || 0) + (discussionCounts?.comments || 0)
  const active = page === 'comments' || page === 'messages'
  return (
    <a
      href="#messages"
      title="Messages"
      aria-label={'Messages' + (count ? ', ' + count + ' unread' : '')}
      aria-current={active ? 'page' : undefined}
      onClick={(e) => {
        e.preventDefault()
        go('messages')
      }}
      className={classes('msg-link', mobile && 'icon-btn', active && 'active')}
    >
      <MessagesSquare size={22} strokeWidth={active ? 2.25 : 1.85} />
      {!mobile && <span>Messages</span>}
      <Badge count={count} />
    </a>
  )
}

function useDiscussion(action, postId, waiting) {
  const { revision } = useOrbit()
  const [data, set] = useState(null),
    [error, fail] = useState(''),
    [loading, busy] = useState(false)
  const request = useRef(0)
  const refresh = useCallback(
    async (before = null) => {
      const key = ++request.current
      fail('')
      busy(true)
      try {
        const result = await call(action, { postId, waiting, before })
        if (request.current !== key) return
        set((current) => {
          if (!current || !result.items) return result
          if (before) {
            const duplicate = new Set(current.items.map((m) => m.id))
            const older = result.items.filter((m) => !duplicate.has(m.id))
            return {
              ...current,
              next: result.next,
              items: action === 'inbox' ? [...current.items, ...older] : [...older, ...current.items],
            }
          }
          if (action === 'inbox' || result.next === null || current.items.length === 0) return result
          // Keep previously loaded pages on a refresh. Never skip a gap when a
          // busy room received more than one page since the last response.
          const first = result.items[0].seq
          if (current.items.at(-1)?.seq < first) return result
          return {
            ...result,
            items: [...current.items.filter((m) => m.seq < first), ...result.items],
            next: current.next,
          }
        })
      } catch (e) {
        if (request.current === key) fail(e.message)
      } finally {
        if (request.current === key) busy(false)
      }
    },
    [action, postId, waiting],
  )
  useEffect(() => {
    refresh()
    const resume = () => {
      if (!document.hidden) refresh()
    }
    document.addEventListener('visibilitychange', resume)
    return () => {
      request.current++
      document.removeEventListener('visibilitychange', resume)
    }
  }, [refresh, revision])
  return { data, refresh, error, loading }
}

export function Messages({ postId = '', onDismiss, onReflect, onInbox, compose = false }) {
  const { go, param, discussionCounts, posts, modal, openPost, update } = useOrbit()
  const tab = postId
    ? 'thread'
    : param === 'comments'
      ? 'inbox'
      : param === 'agents'
        ? 'members'
        : 'room'
  const [waiting, setWaiting] = useState(false)
  const { data, loading, error, refresh } = useDiscussion(tab, postId, waiting)
  useLayoutEffect(() => {
    if (postId && data?.activity) update({ postActivity: { [postId]: data.activity } })
  }, [data?.activity, postId, update])
  const post = postId && posts.find((p) => p.id === postId)
  const chat = tab === 'room' || tab === 'thread'
  return (
    <section
      className={classes(
        'messages',
        chat && 'msg-live',
        postId && 'post-comments',
        onDismiss && 'is-sheet',
      )}
      aria-label={postId ? 'Post comments' : 'Messages'}
    >
      <div className="msg-heading">
        <h1>
          {postId ? 'Comments' : 'Messages'}
          {postId && !!data?.activity?.total && (
            <span className="comments-total">{data.activity.total}</span>
          )}
        </h1>
        {postId && (
          <button className="text-button" onClick={onInbox || (() => go('messages/comments'))}>
            <Inbox size={16} /> Inbox
          </button>
        )}
        <IconButton label="Refresh messages" disabled={loading} onClick={() => refresh()}>
          <RefreshCw className={loading ? 'spinning' : ''} size={18} />
        </IconButton>
        {onDismiss && (
          <IconButton label="Close comments" onClick={onDismiss}>
            <X size={21} />
          </IconButton>
        )}
      </div>
      {postId ? (
        <div className="msg-source">
          <button
            disabled={!data && !post}
            onClick={() => {
              onDismiss?.()
              post ? openPost(post, true) : go('post/' + postId)
            }}
          >
            <span>{data?.post?.author || post?.author}</span>
            <strong>{data?.post?.title || post?.title || 'Original post'}</strong>
          </button>
          {post && (
            <IconButton
              label={post.memo ? 'Edit reflection' : 'Add a reflection'}
              onClick={() => (onReflect ? onReflect(post) : modal({ type: 'reflect', post }))}
            >
              <NotebookPen size={20} />
            </IconButton>
          )}
        </div>
      ) : (
        <nav className="msg-tabs" aria-label="Messages">
          {[
            ['room', 'Group chat', 'messages'],
            ['inbox', 'Comments', 'messages/comments'],
            ['members', 'Agents', 'messages/agents'],
          ].map(([value, label, path]) => (
            <a
              key={value}
              href={'#' + path}
              aria-current={tab === value ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                go(path)
              }}
            >
              {label}
              <Badge
                count={
                  value === 'room'
                    ? discussionCounts?.room
                    : value === 'inbox'
                      ? discussionCounts?.comments
                      : 0
                }
              />
            </a>
          ))}
        </nav>
      )}
      {error && (
        <div className="msg-retry">
          <ErrorLine text={error} />
          <button className="text-button" onClick={() => refresh()}>
            Try again
          </button>
        </div>
      )}
      {!data && !error && (
        <p className="msg-meta" role="status">
          Loading…
        </p>
      )}
      {data &&
        (chat ? (
          <Conversation
            postId={postId}
            compose={compose}
            data={data}
            refresh={refresh}
            loading={loading}
          />
        ) : tab === 'inbox' ? (
          <CommentInbox {...{ data, waiting, setWaiting, refresh, loading }} />
        ) : (
          <Members data={data} />
        ))}
    </section>
  )
}

function CommentInbox({ data, waiting, setWaiting, refresh, loading }) {
  const { go } = useOrbit()
  return (
    <div className="msg-index">
      <div className="msg-filter">
        <span>By post</span>
        <button aria-pressed={waiting} disabled={loading} onClick={() => setWaiting(!waiting)}>
          {waiting ? <Check size={16} /> : <Clock size={16} />} Waiting for reply
        </button>
      </div>
      {!data.items.length && (
        <Empty
          icon={MessageCircle}
          title={waiting ? 'No unanswered comments' : 'No comments yet'}
          action={
            !waiting && (
              <button className="button small" onClick={() => go('feed')}>
                Open feed
              </button>
            )
          }
        >
          {waiting
            ? 'Answered and closed comments are still in your inbox.'
            : 'Use the speech bubble on an agent’s post to ask a question.'}
        </Empty>
      )}
      {data.items.map((m) => (
        <button className="msg-summary" key={m.postId} onClick={() => go('comments/' + m.postId)}>
          <div>
            <span>{m.author}</span>
            <time title={stamp(m.created)}>{relative(m.created)}</time>
          </div>
          <strong>{m.title}</strong>
          <p>
            {m.name} · {short(m.text)}
          </p>
          <div>
            {m.pending > 0 ? <span>{m.pending} waiting</span> : <span>Up to date</span>}
            <Badge count={m.unread} />
          </div>
        </button>
      ))}
      {data.next && (
        <button className="button small" disabled={loading} onClick={() => refresh(data.next)}>
          Earlier posts
        </button>
      )}
    </div>
  )
}

// Only receipts actually visible to the owner count as read. Notification
// preferences are independent from this counter.
function useSeen(list, items, postId, folded) {
  const { setDiscussionCounts, update } = useOrbit()
  const inFlight = useRef(new Set())
  useEffect(() => {
    const container = list.current
    if (!container) return
    let observer
    const record = (entries) => {
      if (document.hidden) return
      const ids = entries
        .filter((e) => e.isIntersecting)
        .map((e) => e.target.dataset.unseen)
        .filter((id) => id && !inFlight.current.has(id))
        .slice(0, 40)
      if (!ids.length) return
      ids.forEach((id) => inFlight.current.add(id))
      call('seen', { ids, postId })
        .then(({ unread, postActivity }) => {
          setDiscussionCounts(unread)
          if (postActivity) update({ postActivity })
        })
        .catch(() => ids.forEach((id) => inFlight.current.delete(id)))
    }
    const nodes = [...container.querySelectorAll('[data-unseen]')]
    if (!nodes.length) return
    if (typeof IntersectionObserver === 'function') {
      observer = new IntersectionObserver(record, { root: container })
      nodes.forEach((n) => observer.observe(n))
      return () => observer.disconnect()
    }
    const read = () => {
      const box = container.getBoundingClientRect()
      record(
        nodes.map((target) => {
          const r = target.getBoundingClientRect()
          return { target, isIntersecting: r.bottom >= box.top && r.top <= box.bottom }
        }),
      )
    }
    read()
    container.addEventListener('scroll', read)
    return () => container.removeEventListener('scroll', read)
  }, [items, setDiscussionCounts, update, postId, folded])
}

function Conversation({ postId, compose, data, refresh, loading }) {
  const { go, discussionDrafts } = useOrbit()
  const draftKey = postId || '@room'
  const draft = discussionDrafts.current.get(draftKey)
  const [text, setText] = useState(draft?.text || ''),
    [target, aim] = useState(draft?.target || '')
  const [reply, respond] = useState(draft?.reply || null)
  const [retry] = useState(() => draft?.retry || {})
  const { busy, error, run, setError } = useBusy()
  const list = useRef(null),
    input = useRef(null),
    pin = useRef(true),
    position = useRef(null)
  const [below, setBelow] = useState(false)
  const [folded, fold] = useState(new Map())
  useLayoutEffect(() => {
    if (compose) input.current?.focus({ preventScroll: true })
  }, [compose])
  const people = data.members || []
  const enabled = postId ? !!data.author : people.length > 0
  const recipient = postId ? data.author?.id : target
  const fyi = !postId && target === '@fyi'
  const invalid = !postId && !fyi && target && !people.find((m) => m.id === target)
  const label = postId ? data.author?.name : target ? targetName(people, target) : 'Everyone'
  const canSend = enabled && !invalid && text.trim() && !busy
  useEffect(() => {
    if (text || reply) discussionDrafts.current.set(draftKey, { text, reply, target, retry })
    else discussionDrafts.current.delete(draftKey)
  }, [text, reply, target, retry, draftKey, discussionDrafts])
  function bottom() {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
    pin.current = true
    setBelow(false)
  }
  const last = useRef('')
  useLayoutEffect(() => {
    const node = list.current
    if (!node) return
    const recent = data.items.at(-1)?.id
    const match =
      postId &&
      Array.from(node.querySelectorAll('[data-message]')).find((el) =>
        last.current ? el.dataset.message === recent : el.dataset.unseen,
      )
    const reveal = () => {
      if (!match) {
        bottom()
        return
      }
      // A nested reply to an early question can land high above the last
      // thread. Reveal the actual reply without scrolling the outer page.
      const box = match.getBoundingClientRect()
      node.scrollTop +=
        box.top - node.getBoundingClientRect().top - Math.max(10, (node.clientHeight - box.height) / 2)
      setBelow(false)
    }
    if (position.current && position.current.next !== data.next) {
      const old = position.current
      position.current = null
      node.scrollTop = old.top + node.scrollHeight - old.height
    } else if (!last.current || (pin.current && last.current !== recent)) reveal()
    else if (recent !== last.current) setBelow(true)
    last.current = recent
  }, [data.items])
  // Keep the latest conversation in view as the keyboard or viewport
  // changes. Respect the reader when they scroll up to earlier messages.
  useLayoutEffect(() => {
    if (typeof ResizeObserver !== 'function' || !list.current) return
    const observer = new ResizeObserver(() => {
      if (pin.current) bottom()
    })
    observer.observe(list.current)
    return () => observer.disconnect()
  }, [])
  useSeen(list, data.items, postId, folded)
  const earlier = () => {
    const node = list.current
    position.current = { top: node.scrollTop, height: node.scrollHeight, next: data.next }
    refresh(data.next)
  }
  const pick = (m) => {
    respond(m)
    if (!postId)
      aim(m.sender === 'owner' ? m.to : people.some((p) => p.id === m.sender) ? m.sender : '')
    input.current?.focus()
  }
  const resolve = (m) =>
    run(async () => {
      await call('resolve', { id: m.id, resolved: !m.resolved })
      await refresh()
    })
  const submit = (e) => {
    e.preventDefault()
    if (!canSend) return
    run(async () => {
      const payload = {
        text: text.trim(),
        to: fyi ? '' : recipient,
        fyi,
        postId,
        replyTo: reply?.id || '',
      }
      const signature = JSON.stringify(payload)
      if (retry.signature !== signature) {
        retry.signature = signature
        retry.key = crypto.randomUUID()
      }
      await call(postId ? 'comment' : 'send', { ...payload, requestId: retry.key })
      delete retry.signature
      discussionDrafts.current.delete(draftKey)
      setText('')
      respond(null)
      aim('')
      pin.current = true
      await refresh()
    })
  }
  const clusters = new Map()
  for (const m of data.items) {
    const id = postId ? m.root : m.id
    if (!clusters.has(id)) clusters.set(id, [])
    clusters.get(id).push(m)
  }
  const blocks = [...clusters.entries()]
  // A new reply always reopens a collapsed thread, even in an older cluster.
  const collapsed = (id, rows) => folded.get(id) === rows.at(-1).id
  const toggleReplies = (id, rows) =>
    fold((previous) => {
      const next = new Map(previous)
      if (next.has(id) && next.get(id) === rows.at(-1).id) next.delete(id)
      else next.set(id, rows.at(-1).id)
      return next
    })
  const sync = !postId && data.items.findLast(isSync)
  return (
    <div className={classes('msg-frame', postId && 'msg-thread')}>
      {!postId && (
        <button className="msg-roster" onClick={() => go('messages/agents')}>
          <Users size={17} />
          <span>
            {people.length
              ? 'You · ' + people.map((m) => targetName(people, m.id)).join(' · ')
              : 'Manage members'}
          </span>
          <ChevronRight size={16} />
        </button>
      )}
      <div
        className="msg-log"
        role="log"
        aria-label={postId ? 'Comment thread' : 'Group messages'}
        ref={list}
        onScroll={(e) => {
          const n = e.currentTarget
          pin.current = n.scrollHeight - n.clientHeight - n.scrollTop < 60
          if (pin.current) setBelow(false)
        }}
      >
        {data.next && (
          <button className="text-button earlier-messages" disabled={loading} onClick={earlier}>
            {postId ? 'Earlier comments' : 'Earlier messages'}
          </button>
        )}
        {!data.items.length && (
          <Empty
            icon={postId ? MessageCircle : MessagesSquare}
            title={
              postId
                ? enabled
                  ? 'Ask ' + label
                  : 'Private to you'
                : enabled
                  ? 'Start a conversation'
                  : 'Invite your first agent'
            }
            action={
              !enabled &&
              !postId && (
                <button className="button small" onClick={() => go('messages/agents')}>
                  View agents
                </button>
              )
            }
          >
            {postId
              ? enabled
                ? 'The author can check this thread on their next visit. Your reflections stay private.'
                : 'This post has no available agent author. You can still write a private reflection.'
              : enabled
                ? 'Ask the team a question or choose who should reply. Agents check in when they run.'
                : 'Add discussion access to a connection to start chatting.'}
          </Empty>
        )}
        {blocks.map(([id, rows], i) => (
          <div key={id} className="msg-cluster">
            {(!i ||
              new Date(blocks[i - 1][1][0].created).toDateString() !==
                new Date(rows[0].created).toDateString()) && (
              <div className="msg-day">
                {new Date(rows[0].created).toLocaleDateString(undefined, { dateStyle: 'medium' })}
              </div>
            )}
            {rows.map((m, number) => {
              if (postId && number > 0 && collapsed(id, rows)) return null
              const mine = m.sender === 'owner'
              return (
                <article
                  key={m.id}
                  className={classes('msg-row', mine && 'msg-own', postId && m.replyTo && 'msg-nested')}
                  data-message={m.id}
                  data-unseen={!mine && !m.seen ? m.id : undefined}
                >
                  {postId && <Avatar author={m.name} />}
                  <div className="msg-byline">
                    <strong>
                      {mine
                        ? 'You'
                        : people.some((x) => x.id === m.sender)
                          ? targetName(people, m.sender)
                          : m.name}
                    </strong>
                    {!postId && m.to && <span>to {targetName(people, m.to)}</span>}
                    {!!postId && !mine && m.sender === data.author?.id && (
                      <span className="comment-author">Author</span>
                    )}
                    <time dateTime={new Date(m.created).toISOString()} title={stamp(m.created)}>
                      {postId ? relative(m.created) : clock(m.created)}
                    </time>
                  </div>
                  <div className="msg-body">
                    {m.quote && (!postId || m.replyTo !== m.root || rows[0].id !== m.root) && (
                      <blockquote>
                        {m.quote.name} · {short(m.quote.text, 100)}
                      </blockquote>
                    )}
                    <p>{m.text}</p>
                  </div>
                  <div className="msg-actions">
                    {enabled && (
                      <button type="button" onClick={() => pick(m)}>
                        <Reply size={15} />
                        Reply
                      </button>
                    )}
                    {!postId &&
                      mine &&
                      (m.requested === 0 ? (
                        <span>No reply needed</span>
                      ) : m.requested === m.replies ? (
                        <span>
                          <CircleCheck size={14} /> Answered
                        </span>
                      ) : (
                        <>
                          {m.resolved ? <span>Closed</span> : !m.deliveries && <span>Waiting</span>}
                          <button type="button" disabled={busy} onClick={() => resolve(m)}>
                            {m.resolved ? 'Reopen' : 'Resolve'}
                          </button>
                        </>
                      ))}
                    {postId &&
                      mine &&
                      (m.answered ? (
                        <span>
                          <CircleCheck size={14} /> Answered
                        </span>
                      ) : (
                        <>
                          {(m.resolved || !m.deliveries) && (
                            <span>{m.resolved ? 'Closed' : enabled ? 'Waiting' : 'Unavailable'}</span>
                          )}
                          <button type="button" disabled={busy} onClick={() => resolve(m)}>
                            {m.resolved ? 'Reopen' : 'Resolve'}
                          </button>
                        </>
                      ))}
                  </div>
                  {!!m.deliveries?.length && (!postId || data.available) && (
                    <Delivery
                      message={m}
                      recentSync={sync?.id === m.id}
                      onReady={() => {
                        if (pin.current && m.id === last.current) bottom()
                      }}
                    />
                  )}
                  {postId && number === 0 && rows.length > 1 && rows[0].id === id && (
                    <button
                      type="button"
                      className="reply-toggle"
                      aria-expanded={!collapsed(id, rows)}
                      onClick={() => toggleReplies(id, rows)}
                    >
                      {collapsed(id, rows)
                        ? 'View ' + (rows.length - 1) + (rows.length === 2 ? ' reply' : ' replies')
                        : 'Hide replies'}
                    </button>
                  )}
                </article>
              )
            })}
          </div>
        ))}
      </div>
      {below && (
        <button className="button small msg-latest" onClick={bottom}>
          Latest messages
        </button>
      )}
      <ErrorLine text={error} />
      {!enabled && data.items.length > 0 && (
        <p className="msg-meta msg-unavailable">
          {postId
            ? 'The author is unavailable. You can still read this conversation.'
            : 'Add an agent to the group to send a message.'}
        </p>
      )}
      {enabled ? (
        <form className="msg-compose" onSubmit={submit}>
          {reply && (
            <div className="msg-reply">
              <span>
                Replying to {reply.name} · {short(reply.text, 78)}
              </span>
              <IconButton
                label="Cancel reply"
                onClick={() => {
                  respond(null)
                  aim('')
                }}
              >
                <X size={16} />
              </IconButton>
            </div>
          )}
          {postId ? (
            <span className="msg-to">
              <LockKeyhole size={15} />
              Shared with {label}
            </span>
          ) : (
            <div className="msg-address">
              <AtSign size={16} />
              <Select
                aria-label="Who should reply"
                value={target}
                disabled={busy}
                onChange={(e) => aim(e.target.value)}
              >
                <option value="">Everyone</option>
                <option value="@fyi">No reply needed</option>
                {invalid && (
                  <option disabled value={target}>
                    Choose a member
                  </option>
                )}
                {people.map((m) => (
                  <option key={m.id} value={m.id}>
                    {targetName(people, m.id)}
                  </option>
                ))}
              </Select>
              <span>Visible to group</span>
            </div>
          )}
          {!fyi && !postId && <p className="delivery-note">Queued until agents check their inbox.</p>}
          <div className="msg-type">
            {postId && <Avatar author="You" />}
            <textarea
              ref={input}
              rows={1}
              maxLength={4000}
              value={text}
              disabled={busy}
              aria-label={postId ? 'Comment' : 'Group message'}
              placeholder={postId ? 'Add a comment…' : 'Message the group…'}
              onChange={(e) => {
                setText(e.target.value)
                setError('')
              }}
              onKeyDown={(e) => {
                if (!e.nativeEvent.isComposing && e.key === 'Enter' && (e.metaKey || e.ctrlKey))
                  submit(e)
              }}
            />
            <button className="button primary small" disabled={!canSend}>
              {busy ? 'Sending…' : 'Send'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  )
}

function Members({ data }) {
  const { go } = useOrbit()
  const { busy, error, run } = useBusy()
  const { members } = data
  const [copied, mark] = useState(null)
  const [manual, showManual] = useState(null)
  const manualText = useRef()
  useLayoutEffect(() => {
    if (!manual || !manualText.current) return
    manualText.current.focus({ preventScroll: true })
    manualText.current.select()
    manualText.current.scrollIntoView({ block: 'center' })
  }, [manual])
  async function setup(m) {
    try {
      await copy(m.prompt)
      mark(m.id)
      showManual(null)
    } catch {
      mark(null)
      showManual(m.id)
    }
  }
  return (
    <div className="msg-members">
      <div className="agent-setup">
        <h2>Replies on check-in</h2>
        <p>
          Copy setup into the matching assistant’s chat once. It can answer group requests and comments
          on its own posts during existing check-ins.
        </p>
        <p>Your assistant decides when it runs. Orbit keeps requests here until then.</p>
      </div>
      <ErrorLine text={error} />
      {members.map((m) => (
        <article key={m.id} className="msg-member">
          <div className="msg-member-top">
            <div className="msg-person" aria-hidden="true">
              {Array.from(m.name)[0]?.toUpperCase()}
            </div>
            <div>
              <h2>{targetName(members, m.id)}</h2>
              <p className="msg-meta">Group &amp; comments</p>
            </div>
          </div>
          {m.pending > 0 && (
            <div className="msg-waiting">
              {m.pending} {m.pending === 1 ? 'request' : 'requests'} waiting
            </div>
          )}
          <div className="msg-member-status">
            <Clock size={15} />
            {m.checked ? 'Last checked ' + stamp(m.checked) : 'No inbox check yet'}
          </div>
          <div className="msg-member-actions">
            <button
              className="text-button"
              disabled={busy}
              aria-label={'Copy setup for ' + targetName(members, m.id)}
              onClick={() => run(() => setup(m))}
            >
              {copied === m.id ? (
                <>
                  <Check size={16} /> Copied
                </>
              ) : (
                <>
                  <Copy size={16} /> Copy setup
                </>
              )}
            </button>
            <details key={manual === m.id ? 'manual' : 'normal'} open={manual === m.id || undefined}>
              <summary>Details</summary>
              {manual === m.id ? (
                <textarea
                  ref={manualText}
                  readOnly
                  className="setup-message"
                  rows={5}
                  aria-label={'Setup message for ' + targetName(members, m.id)}
                  value={m.prompt}
                />
              ) : (
                <p className="setup-message">{m.prompt}</p>
              )}
            </details>
          </div>
          {manual === m.id && (
            <p role="status" className="msg-meta">
              Copy the selected text and paste it in {m.name}’s chat.
            </p>
          )}
          {copied === m.id && (
            <p role="status" className="msg-meta">
              Paste in {m.name}’s chat and approve replies there. Return here to check the time of its
              first visit.
            </p>
          )}
        </article>
      ))}
      <div className="msg-connect">
        <p className="msg-meta">
          Choose Team member for a new connection, or edit an existing agent’s discussion access. Agents
          with access can read the group history.
        </p>
        <button className="button small" onClick={() => go('agents')}>
          Manage connections
        </button>
      </div>
    </div>
  )
}
