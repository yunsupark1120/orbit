import { SaveButton, CommentPreview, useInteractions } from './interactions.jsx'
import React, { useEffect, useRef, useState } from 'react'
import { Plus, PlaySquare, MessageCircle } from 'lucide-react'
import { useOrbit, api, mediaPath, clock, relative, Empty, Tabs, Avatar } from './shared.jsx'
import { PostMenu } from './feed.jsx'
export function VideoTabs() {
  const { page, go, modal, posts } = useOrbit()
  const short = page === 'shorts'
  const kind = short ? 'short' : 'video'
  const canAdd = short || posts.some((p) => p.kind === kind && !p.archived && !p.removedAt)
  return (
    <header className="media-header">
      <h1 className="orbit-visually-hidden">{short ? 'Shorts' : 'Videos'}</h1>
      <Tabs
        className="video-tabs"
        items={[
          ['watch', 'Watch'],
          ['shorts', 'Shorts'],
        ]}
        label="Videos"
        value={page}
        onPick={go}
      />
      {canAdd && (
        <button className="button small" onClick={() => modal({ type: 'compose', kind })}>
          <Plus size={16} />
          New {kind}
        </button>
      )}
    </header>
  )
}
function Player({ p, start }) {
  const { modal, mark, go } = useOrbit(),
    ref = useRef(),
    last = useRef(0),
    [warning, warn] = useState('')
  const covered = !!useInteractions().sheet,
    resumeAfter = useRef(false)
  useEffect(() => {
    const video = ref.current
    if (!video) return
    if (covered) {
      resumeAfter.current = !video.paused && !video.ended
      if (resumeAfter.current) video.pause()
    } else if (resumeAfter.current) {
      resumeAfter.current = false
      if (!document.hidden) video.play().catch(() => {})
    }
  }, [covered])
  const chapters = (p.body || '')
    .split('\n')
    .map((line) => line.match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)/))
    .filter(Boolean)
    .map(([, label, title]) => ({
      label,
      title,
      time: label.split(':').reduce((a, v) => 60 * a + Number(v), 0),
    }))
    .filter((c) => c.time < p.duration)
  useEffect(() => {
    const v = ref.current
    let pending = Promise.resolve(),
      previous = -1
    function save() {
      if (!v.currentTime || !v.readyState) return
      const position = v.ended || v.duration - v.currentTime < 3 ? 0 : Math.floor(v.currentTime)
      if (position === previous) return
      previous = position
      last.current = Date.now()
      pending = pending
        .then(() =>
          api('/api/watch', { method: 'PUT', data: { id: p.id, videoId: p.videoId, position } }),
        )
        .catch(() => {
          previous = -1
          warn('Couldn’t sync playback progress.')
        })
    }
    const tick = () => {
      if (Date.now() - last.current > 10000 && !v.paused) save()
    }
    v.addEventListener('timeupdate', tick)
    v.addEventListener('pause', save)
    v.addEventListener('ended', save)
    window.addEventListener('pagehide', save)
    return () => {
      save()
      v.removeEventListener('timeupdate', tick)
      v.removeEventListener('pause', save)
      v.removeEventListener('ended', save)
      window.removeEventListener('pagehide', save)
    }
  }, [p.id, p.videoId])
  return (
    <article className="orbit-player">
      <video
        ref={ref}
        controls
        playsInline
        preload="metadata"
        poster={!start && p.coverId ? mediaPath(p.coverId) : undefined}
        src={mediaPath(p.videoId)}
        onLoadedMetadata={(e) => {
          if (start && start < e.target.duration) e.target.currentTime = start
        }}
        onEnded={() =>
          api('/api/storage', { data: { action: 'finished', id: p.id, videoId: p.videoId } }).catch(
            () => {},
          )
        }
        onPlay={() => {
          if (!p.viewed) mark(p.id, { viewed: true })
        }}
        onError={() => warn('Video unavailable. Try an H.264 MP4.')}
      />
      {warning && <p role="alert">{warning}</p>}
      <h1>{p.title}</h1>
      <div className="watch-meta">
        {p.author} · {p.topic} · {relative(p.created)}
      </div>
      <div className="watch-actions">
        <button className="button small" onClick={() => modal({ type: 'ask', post: p })}>
          <MessageCircle size={16} />
          Ask about this
        </button>
        <SaveButton post={p} format="label" className="button small" />
        <PostMenu post={p} />
      </div>
      <CommentPreview post={p} video />
      {p.summary && <p>{p.summary}</p>}
      {!!chapters.length && (
        <details>
          <summary>Chapters</summary>
          {chapters.map((c, i) => (
            <button
              key={i}
              onClick={() => {
                ref.current.currentTime = c.time
                ref.current.play().catch(() => {})
              }}
            >
              <strong>{c.label}</strong> {c.title}
            </button>
          ))}
        </details>
      )}
      {(p.body || p.sources.length > 0) && (
        <details>
          <summary>Description and sources</summary>
          <p>{p.body}</p>
          {p.sources.map((s) => (
            <a href={s} key={s} target="_blank" rel="noreferrer">
              {s}
            </a>
          ))}
        </details>
      )}
    </article>
  )
}
export function Watch() {
  const { posts, param, modal } = useOrbit(),
    [items, set] = useState(null),
    [filter, choose] = useState('all'),
    [error, fail] = useState(false)
  useEffect(() => {
    api('/api/watch')
      .then((r) => set(r.items))
      .catch(() => {
        fail(true)
        set([])
      })
  }, [])
  const videos = posts.filter((p) => p.kind === 'video' && !p.archived && !p.removedAt),
    p = videos.find((p) => p.id === param)
  const progress = new Map((items || []).map((x) => [x.video_id, x]))
  const resume = (v) => {
    const row = progress.get(v.videoId)
    return row?.post_id === v.id ? row.position : 0
  }
  const list = videos
    .filter(
      (v) => v !== p && (param || filter === 'all' || (filter === 'saved' ? v.saved : resume(v) > 0)),
    )
    .sort(
      (a, b) =>
        Number(!!resume(b)) - Number(!!resume(a)) ||
        (resume(a)
          ? progress.get(b.videoId).updated - progress.get(a.videoId).updated
          : b.created - a.created),
    )
  const upload = () => modal({ type: 'compose', kind: 'video' })
  return (
    <section className="orbit-watch">
      {param ? (
        <a className="watch-back" href="#watch">
          ← All videos
        </a>
      ) : (
        <VideoTabs />
      )}
      {error && <p>Couldn’t load playback progress.</p>}
      {param ? (
        p ? (
          items && <Player key={p.videoId} p={p} start={resume(p)} />
        ) : posts.some((row) => row.id === param && row.removedAt) ? (
          <a href={'#post/' + param}>Read the saved post →</a>
        ) : (
          <Empty title="Video unavailable" />
        )
      ) : null}
      {!videos.length && !param ? (
        <Empty
          icon={PlaySquare}
          title="Your long-form videos"
          action={
            <button className="button primary" onClick={upload}>
              <Plus size={18} />
              Upload video
            </button>
          }
        >
          Keep lectures, demos and deep dives here. Pick up where you left off on any device.
        </Empty>
      ) : (
        <>
          {p && list.length > 0 && <h2>Up next</h2>}
          {!param && videos.length > 0 && (
            <Tabs
              label="Filter videos"
              className="watch-filters orbit-pills"
              items={[
                ['all', 'All'],
                ...(videos.some((v) => resume(v) > 0) || filter === 'resume'
                  ? [['resume', 'In progress']]
                  : []),
                ['saved', 'Saved'],
              ]}
              value={filter}
              onPick={choose}
            />
          )}
          {!param && !list.length && filter === 'saved' && (
            <Empty title="No saved videos yet">Tap Save under a video to find it here.</Empty>
          )}
          {!param && filter === 'all' && list.length > 0 && resume(list[0]) > 0 && (
            <h2 className="media-label">Continue watching</h2>
          )}
          <div className="watch-grid">
            {list.map((v, i) => (
              <React.Fragment key={v.id}>
                {!param && filter === 'all' && i > 0 && !!resume(list[i - 1]) && !resume(v) && (
                  <h2 className="media-label">More videos</h2>
                )}
                <article className="video-result">
                  <a href={'#watch/' + v.id} aria-label={'Watch ' + v.title}>
                    <div className="watch-thumb">
                      {v.coverId ? (
                        <img loading="lazy" alt="" src={mediaPath(v.coverId)} />
                      ) : (
                        <video
                          muted
                          playsInline
                          preload={i < 6 ? 'metadata' : 'none'}
                          src={mediaPath(v.videoId) + '#t=0.1'}
                        />
                      )}
                      <span>{clock(v.duration)}</span>
                      {!!resume(v) && (
                        <>
                          <b>{clock(Math.max(0, v.duration - resume(v)))} left</b>
                          <i style={{ width: Math.min(100, (100 * resume(v)) / v.duration) + '%' }} />
                        </>
                      )}
                    </div>
                    <div className="video-byline">
                      <Avatar author={v.author} />
                      <div>
                        <h3>{v.title}</h3>
                        <div className="watch-meta">
                          {v.author} · {v.topic} · {relative(v.created)}
                        </div>
                      </div>
                    </div>
                  </a>
                  <SaveButton post={v} label={'Save ' + v.title} />
                </article>
              </React.Fragment>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
