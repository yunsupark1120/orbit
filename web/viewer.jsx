import { useInteractions } from './interactions.jsx'
import React, { useCallback, useState, useEffect, useLayoutEffect, useRef } from 'react'
import {
  Volume2,
  VolumeX,
  Play,
  Pause,
  ChevronUp,
  ChevronDown,
  X,
  BookOpenText,
  RotateCcw,
  Pin,
} from 'lucide-react'
import { api, useOrbit, IconButton, clock, mediaPath, backdrop, Modal, classes } from './shared.jsx'
import { PostActions } from './feed.jsx'

import { speeds as playbackRates } from '../common/timer.js'
const speedKey = 'orbit-playback-rate'
const videoPath = (p) => (p.videoId ? mediaPath(p.videoId) : null)
const clamp = (x, max) => Math.max(0, Math.min(x, max))

function savedRate() {
  try {
    const rate = Number(window.localStorage.getItem(speedKey))
    if (playbackRates.includes(rate)) return rate
  } catch {}
  return 1
}

// Keep the scroll surface and the order of its snap targets stable throughout
// a viewing session. An edit, pin or view receipt can still update a post.
export function Viewer({ post, onClose, filter = 'all' }) {
  const { shorts, mark, widgets, saveWidget, notify, cursor } = useOrbit()
  const included = (p) => filter === 'all' || (filter === 'saved' ? p.saved : !p.viewed)
  const [queue, setQueue] = useState(() => {
    const rows = shorts.filter((p) => p.id === post.id || included(p))
    return rows.some((p) => p.id === post.id) ? rows : [post]
  })
  const loadingOlder = useRef(!!cursor)
  useEffect(() => {
    if (!loadingOlder.current) return
    if (!cursor) loadingOlder.current = false
    const known = new Set(queue.map((p) => p.id))
    const older = shorts.filter((p) => !known.has(p.id) && included(p))
    if (older.length) setQueue([...queue, ...older])
  }, [cursor, queue, shorts])
  const latest = new Map(shorts.map((p) => [p.id, p]))
  const [index, setIndex] = useState(() => queue.findIndex((p) => p.id === post.id))
  const active = useRef(index)
  const seen = useRef(new Set([post.id]))
  const rail = useRef(null)
  const p = latest.get(queue[index].id) || queue[index]
  const [speed, setSpeed] = useState(() =>
    widgets.playback.version ? widgets.playback.value : savedRate(),
  )
  const saveRate = useRef({ version: widgets.playback.version, pending: Promise.resolve() })
  const [muted, mute] = useState(() => sessionStorage.getItem('orbit-volume') !== 'on')
  const [light] = useState(
    () =>
      !!navigator.connection?.saveData ||
      ['slow-2g', '2g'].includes(navigator.connection?.effectiveType),
  )

  const select = useCallback((i) => {
    if (i === active.current) return
    active.current = i
    setIndex(i)
  }, [])
  const step = useCallback(
    (delta) => {
      const el = rail.current
      const next = clamp(active.current + delta, queue.length - 1)
      if (!el || next === active.current) return
      if (!el.clientHeight) return select(next)
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      el.scrollTo({ top: el.clientHeight * next, behavior: reduce ? 'instant' : 'smooth' })
    },
    [queue, select],
  )
  useLayoutEffect(() => {
    const el = rail.current
    let height = 0
    const align = () => {
      if (!el.clientHeight || el.clientHeight === height) return
      height = el.clientHeight
      el.scrollTop = active.current * height
    }
    const scroll = () => {
      if (!el.clientHeight) return
      if (height !== el.clientHeight && height) return align()
      height = el.clientHeight
      const position = el.scrollTop / height
      // A small dead band avoids toggling sound back and forth on a
      // slow swipe held exactly between two videos.
      if (Math.abs(position - active.current) > 0.54)
        select(clamp(Math.round(position), el.childElementCount - 1))
    }
    align()
    const frame = requestAnimationFrame(align)
    const observer = window.ResizeObserver ? new window.ResizeObserver(align) : null
    observer?.observe(el)
    el.addEventListener('scroll', scroll, { passive: true })
    window.addEventListener('resize', align)
    return () => {
      cancelAnimationFrame(frame)
      observer?.disconnect()
      el.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', align)
    }
  }, [select])
  useEffect(() => {
    if (p.viewed || seen.current.has(p.id)) return
    // Preloading or briefly crossing a page on the way to another short
    // must never count as watching it.
    const timer = setTimeout(() => {
      if (active.current !== index || document.hidden) return
      seen.current.add(p.id)
      mark(p.id, { viewed: true })
    }, 360)
    return () => clearTimeout(timer)
  }, [p.id, p.viewed, mark, index])

  const sound = useCallback((off) => {
    try {
      sessionStorage.setItem('orbit-volume', off ? 'off' : 'on')
    } catch {}
    mute(off)
  }, [])
  function changeSpeed(e) {
    const rate = Number(e.target.value)
    setSpeed(rate)
    try {
      window.localStorage.setItem(speedKey, String(rate))
    } catch {}
    const queue = saveRate.current
    queue.pending = queue.pending
      .then(async () => {
        const result = await saveWidget('playback', rate, queue.version)
        queue.version = result.version
      })
      .catch(() => notify('Playback speed changed for this session. Sync paused.', true))
  }
  const video = !!videoPath(p)
  useEffect(() => {
    const key = (e) => {
      if (document.querySelectorAll('dialog[open]').length > 1) return
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)
      )
        return
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault()
        step(e.key === 'ArrowDown' ? 1 : -1)
      } else if (e.key?.toLowerCase() === 'm' && video) {
        e.preventDefault()
        sound(!muted)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [step, muted, sound, video])
  return (
    <Modal onClose={onClose} aria={'Watch ' + p.title} className="viewer">
      <div className="stage">
        <div className="viewer-top">
          <IconButton label="Close short" onClick={onClose}>
            <X />
          </IconButton>
          <span>Shorts</span>
          <small className="short-count" aria-live="polite" aria-atomic="true">
            {index + 1} / {queue.length}
          </small>
          {!p.archived && (
            <IconButton
              label={p.pinnedAt ? 'Unpin short' : 'Pin short'}
              aria-pressed={!!p.pinnedAt}
              onClick={() =>
                mark(p.id, { pinned: !p.pinnedAt }, p.pinnedAt ? 'Short unpinned' : 'Short pinned')
              }
            >
              <Pin fill={p.pinnedAt ? 'currentColor' : 'none'} />
            </IconButton>
          )}
          {video && (
            <label className="speed-picker" title="Playback speed">
              <strong aria-hidden="true">{speed}×</strong>
              <ChevronDown aria-hidden="true" size={14} />
              <select aria-label="Playback speed" value={speed} onChange={changeSpeed}>
                {playbackRates.map((rate) => (
                  <option value={rate} key={rate}>
                    {rate}×
                  </option>
                ))}
              </select>
            </label>
          )}
          {video && (
            <IconButton label={muted ? 'Unmute' : 'Mute'} onClick={() => sound(!muted)}>
              {muted ? <VolumeX /> : <Volume2 />}
            </IconButton>
          )}
        </div>
        <div
          className="short-stream"
          ref={rail}
          aria-label="Shorts"
          role="region"
          aria-roledescription="carousel"
        >
          {queue.map((item, i) => {
            const focus = i === index,
              distance = Math.abs(i - index)
            const current = latest.get(item.id) || item
            return (
              <section
                key={item.id}
                className="short-frame"
                aria-label={i + 1 + ' of ' + queue.length}
                aria-hidden={!focus}
                inert={!focus}
                data-active={focus}
              >
                {distance <= 1 ? (
                  <ShortPlayer
                    key={videoPath(current) || 'cards-' + current.version}
                    post={current}
                    focus={focus}
                    speed={speed}
                    muted={muted}
                    sound={sound}
                    light={light}
                    step={step}
                    prev={i > 0}
                    next={i + 1 < queue.length}
                  />
                ) : distance === 2 && backdrop(current) ? (
                  <img className="short-preview" src={backdrop(current)} alt="" decoding="async" />
                ) : null}
              </section>
            )
          })}
        </div>
      </div>
    </Modal>
  )
}

function ShortPlayer({ post: p, focus, speed, muted, sound, light, step, prev, next }) {
  const { openPost } = useOrbit()
  const covered = !!useInteractions().sheet,
    resumeAfter = useRef(false)
  const asset = videoPath(p),
    artwork = backdrop(p)
  const video = useRef(null),
    slider = useRef(null),
    motion = useRef(null)
  const attempt = useRef(0),
    time = useRef(0),
    displayed = useRef(0)
  const [playing, play] = useState(false)
  const [duration, setDuration] = useState(p.duration || 0)
  const [second, setSecond] = useState(0)
  const [ended, finish] = useState(false)
  const [error, fail] = useState(false)
  const [waiting, buffer] = useState(!!asset)
  const [slow, showLoading] = useState(false)
  const scene = Math.min(p.cards.length - 1, Math.floor(second / 5)),
    card = p.cards[scene]
  const progress = useCallback(
    (val) => {
      if (!Number.isFinite(val)) return
      time.current = val
      const fraction = duration ? clamp(val / duration, 1) : 0
      if (slider.current) {
        slider.current.value = String(val)
        slider.current.style.setProperty('--pos', 100 * fraction + '%')
      }
      if (motion.current) motion.current.style.setProperty('--fraction', String(fraction))
      const now = Math.floor(val)
      if (displayed.current !== now) {
        displayed.current = now
        setSecond(now)
      }
    },
    [duration],
  )
  useLayoutEffect(() => {
    progress(time.current)
  }, [progress])
  function seek(t) {
    const target = clamp(t, duration)
    progress(target)
    finish(false)
    if (video.current) video.current.currentTime = target
  }
  function stop() {
    ++attempt.current
    video.current?.pause()
    play(false)
    buffer(false)
  }
  async function start() {
    if (!focus || covered || document.hidden) return
    const v = video.current
    if (ended || v?.ended) seek(0)
    if (!v) {
      play(true)
      return
    }
    if (error) {
      fail(false)
      v.load()
    }
    const id = ++attempt.current
    const pending = () => attempt.current === id && v.isConnected && !document.hidden
    v.muted = muted
    buffer(v.readyState < 3)
    try {
      await v.play()
      if (pending()) {
        play(true)
        buffer(false)
      }
    } catch (e) {
      if (!pending()) return
      if (!v.muted && e?.name === 'NotAllowedError') {
        v.muted = true
        sound(true)
        try {
          await v.play()
          if (pending()) {
            play(true)
            buffer(false)
          }
          return
        } catch {}
      }
      if (!pending()) return
      buffer(false)
      play(false)
      if (v.error || e?.name === 'NotSupportedError') fail(true)
    }
  }
  function toggle() {
    if (playing || (video.current && !video.current.paused && !ended)) stop()
    else start()
  }
  useLayoutEffect(() => {
    const v = video.current
    if (!v) return
    v.preservesPitch = true
    v.defaultPlaybackRate = speed
    v.playbackRate = speed
    v.muted = !focus || muted
  }, [asset, speed, focus, muted])

  // A layout cleanup silences the old clip before the newly active one
  // starts, even if a previous play() promise hasn't settled yet.
  useLayoutEffect(() => {
    const v = video.current
    if (!focus) {
      play(false)
      return
    }
    start()
    const hide = () => {
      if (document.hidden) stop()
    }
    const leave = () => stop()
    document.addEventListener('visibilitychange', hide)
    window.addEventListener('pagehide', leave)
    return () => {
      ++attempt.current
      document.removeEventListener('visibilitychange', hide)
      window.removeEventListener('pagehide', leave)
      if (v) {
        v.muted = true
        v.pause()
      }
    }
  }, [focus, asset])
  // Pause only the active item. A manual pause must survive opening comments.
  useLayoutEffect(() => {
    if (!focus) {
      resumeAfter.current = false
      return
    }
    if (covered) {
      resumeAfter.current = !ended && (playing || !!(video.current && !video.current.paused))
      stop()
    } else if (resumeAfter.current) {
      resumeAfter.current = false
      if (!document.hidden) start()
    }
  }, [covered, focus])
  useEffect(() => {
    if (!focus || !waiting || error) {
      showLoading(false)
      return
    }
    const timer = setTimeout(() => showLoading(true), 260)
    return () => clearTimeout(timer)
  }, [focus, waiting, error])
  useEffect(() => {
    if (!focus || !playing) return
    let last = performance.now(),
      frame
    function tick(now) {
      const v = video.current
      const t = v ? v.currentTime : time.current + Math.max(0, now - last) / 1000
      last = now
      if (!v && t >= duration) {
        progress(duration)
        play(false)
        finish(true)
        return
      }
      progress(t)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [duration, playing, focus, progress])
  useEffect(() => {
    if (!focus) return
    const key = (e) => {
      if (document.querySelectorAll('dialog[open]').length > 1) return
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target?.tagName)
      )
        return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        seek(time.current + (e.key === 'ArrowRight' ? 5 : -5))
      } else if (e.key === ' ' && e.target?.tagName !== 'BUTTON') {
        e.preventDefault()
        toggle()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [focus, playing, muted, ended, duration, error])
  return (
    <>
      <button
        className="video-screen"
        aria-label={error ? 'Retry video' : ended ? 'Replay' : playing ? 'Pause' : 'Play'}
        onClick={toggle}
      >
        {asset ? (
          <video
            playsInline
            disablePictureInPicture
            preload={focus || !light ? 'auto' : 'metadata'}
            muted={!focus || muted}
            poster={artwork || undefined}
            ref={video}
            src={asset}
            onPlaying={(e) => {
              if (!focus || covered || document.hidden) {
                e.currentTarget.pause()
                return
              }
              if (!e.currentTarget.paused) {
                play(true)
                buffer(false)
                fail(false)
              }
            }}
            onWaiting={() => {
              if (focus) buffer(true)
            }}
            onCanPlay={() => buffer(false)}
            onPause={(e) => {
              if (focus && e.currentTarget.paused) {
                play(false)
                buffer(false)
                progress(e.currentTarget.currentTime)
              }
            }}
            onTimeUpdate={(e) => {
              if (focus && !playing) progress(e.currentTarget.currentTime)
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration
              if (Number.isFinite(d) && d > 0) setDuration(d)
            }}
            onEnded={() => {
              if (focus && p.videoId)
                api('/api/storage', {
                  data: { action: 'finished', id: p.id, videoId: p.videoId },
                }).catch(() => {})
              finish(true)
              play(false)
              buffer(false)
              progress(duration)
            }}
            onError={() => {
              fail(true)
              play(false)
              buffer(false)
            }}
          />
        ) : (
          card && (
            <div className={'motion ' + p.cover} ref={motion}>
              {artwork && <img src={artwork} alt="" />}
              <div className="orbital-art">
                <i />
                <i />
                <i />
              </div>
              <div className="motion-scrim" />
              <div
                key={scene}
                className={classes(
                  'motion-card',
                  card.title.length + card.text.length > 180 && 'dense',
                )}
                style={{ animationPlayState: playing && focus ? 'running' : 'paused' }}
              >
                <span>{p.topic}</span>
                <h2>{card.title}</h2>
                <p>{card.text}</p>
              </div>
            </div>
          )
        )}
        {focus && !playing && !error && !waiting && (
          <span className="hero-play">
            {ended ? <RotateCcw size={32} /> : <Play fill="currentColor" size={30} />}
          </span>
        )}
        {focus && waiting && slow && !error && <span className="video-loading">Loading…</span>}
        {focus && error && <span className="video-error">Couldn’t play this video. Tap to retry.</span>}
      </button>
      <div className="viewer-bottom">
        <div className="scrubber">
          <IconButton label={playing ? 'Pause short' : 'Play short'} onClick={toggle}>
            {playing ? <Pause fill="currentColor" size={17} /> : <Play size={17} fill="currentColor" />}
          </IconButton>
          <input
            ref={slider}
            aria-label="Playback position"
            type="range"
            min={0}
            max={duration || 1}
            step="0.05"
            defaultValue={0}
            onChange={(e) => seek(+e.target.value)}
          />
          <span>
            {clock(second)} / {clock(duration)}
          </span>
        </div>
        <button className="details-short" onClick={() => openPost(p, true)}>
          <span>{p.title}</span>
          <BookOpenText size={18} />
        </button>
        <div className="short-foot">
          <PostActions post={p} compact slide={!asset && card ? scene + 1 : 0} />
          <IconButton disabled={!prev} onClick={() => step(-1)} label="Previous short">
            <ChevronUp />
          </IconButton>
          <IconButton disabled={!next} onClick={() => step(1)} label="Next short">
            <ChevronDown />
          </IconButton>
        </div>
      </div>
    </>
  )
}
