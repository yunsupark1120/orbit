import React, { useEffect, useState } from 'react'
import { Shield, ShieldCheck, RefreshCw, Trash2, ChevronDown, HardDrive, Copy } from 'lucide-react'
import { api, copy, useOrbit, useBusy, ErrorLine, Modal } from './shared.jsx'

const names = {
  short: 'Shorts',
  video: 'Long videos',
  history: 'Previous cuts',
  unused: 'Unlinked',
  other: 'Other uploads',
  partial: 'Incomplete',
}
const colors = ['#6748dc', '#36a59b', '#f0aa49', '#d37495', '#b6bac9', '#748bdc']
const size = (n) =>
  n >= 1e9
    ? (n / 1e9).toFixed(2) + ' GB'
    : n >= 1e6
      ? (n / 1e6).toFixed(1) + ' MB'
      : n >= 1000
        ? Math.ceil(n / 1000) + ' KB'
        : n + ' B'
const sum = (files) => files.reduce((n, f) => n + f.size, 0)
const date = (n) =>
  new Date(n).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const describe = (f) => (f.type === 'history' ? 'Cut v' + f.version : names[f.type])
function Rules({ data, save, busy }) {
  const [s, set] = useState(data.settings)
  const field = (k, label, min, max, step = 1) => (
    <label>
      {label}
      <input
        type="number"
        required
        min={min}
        max={max}
        step={step}
        value={s[k]}
        onChange={(e) => set({ ...s, [k]: e.target.value })}
      />
    </label>
  )
  const toggle = (k, label) => (
    <label className="sp-check">
      <input type="checkbox" checked={s[k]} onChange={(e) => set({ ...s, [k]: e.target.checked })} />
      {label}
    </label>
  )
  return (
    <details className="sp-card sp-rules">
      <summary>
        Budget &amp; automatic cleanup <ChevronDown size={18} />
      </summary>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const settings = { ...s }
          for (const k of ['budget', 'warning', 'history', 'watched']) settings[k] = Number(s[k])
          save(settings)
        }}
      >
        <div className="sp-fields">
          {field('budget', 'Budget (GB)', 0.01, 10000, 0.01)}
          {field('warning', 'Warn at (%)', 1, 100)}
        </div>
        <small>This is your own warning threshold. Orbit can still accept uploads above it.</small>
        <div className="sp-fields">
          {field('history', 'Old cuts (days)', 1, 3650)}
          {field('watched', 'Watched (days)', 1, 3650)}
        </div>
        {toggle('autoHistory', 'Auto-delete older cuts after this many days')}
        {toggle('autoWatched', 'Auto-delete watched files after this many days')}
        <small>
          Orbit checks once a day when opened. It permanently removes up to 8 eligible files per check,
          including archived items. The watch timer starts when playback reaches the end and resets on
          completion. Automatic removal requires post text for current videos. Protected, saved, pinned
          and shared files stay.
        </small>
        <button className="button primary" disabled={busy}>
          Save rules
        </button>
        {data.last && (
          <small>
            Last automatic check · {date(data.last.at)} · {size(data.last.freed)} freed
          </small>
        )}
      </form>
    </details>
  )
}
export function Storage() {
  const { load, notify, posts, modal } = useOrbit()
  const [preview, play] = useState(null)
  const [data, set] = useState(null),
    [filter, change] = useState('all'),
    [query, search] = useState(''),
    [ids, pick] = useState([]),
    [limit, more] = useState(15),
    [confirm, review] = useState(null)
  const { run, busy, error } = useBusy()
  const request = (action, message) =>
    run(async () => {
      try {
        const r = await api('/api/storage', action ? { data: action } : {})
        set(r)
        pick([])
        review(null)
        more(15)
        if (message) notify(message)
        if (r.freed !== undefined) notify(r.freed ? 'Freed ' + size(r.freed) : 'No bytes to free.')
        if (action) await load(true)
      } catch (e) {
        review(null)
        throw e
      }
    })
  useEffect(() => {
    request()
  }, [])
  if (!data)
    return (
      <section className="sp">
        <h1>Storage manager</h1>
        <ErrorLine text={error} />
        {error ? (
          <button className="button" onClick={() => request()}>
            Retry
          </button>
        ) : (
          <p>Checking uploads…</p>
        )}
      </section>
    )
  const { items, settings: s, groups, bytes, recent, removed } = data
  const pct = bytes / 1e7 / s.budget,
    warning = pct >= s.warning
  const candidates = items.filter((f) => f.eligible)
  const visible = items.filter(
    (f) =>
      (filter === 'all' ||
        filter === f.type ||
        (filter === 'ready' && f.eligible) ||
        (filter === 'locked' && f.locked)) &&
      f.title.toLowerCase().includes(query.trim().toLowerCase()),
  )
  const selected = items.filter((f) => ids.includes(f.id))
  const tab = (k) => {
    change(k)
    more(15)
    pick([])
    search('')
  }
  const remove = () =>
    request({
      action: 'remove',
      confirm: true,
      files: selected.map(({ id, type, post, version }) => ({ id, type, post, version })),
    })
  const summary = confirm?.settings
  return (
    <section className="sp">
      <div className="sp-head">
        <h1>Storage manager</h1>
        <button aria-label="Refresh storage" disabled={busy} onClick={() => request()}>
          <RefreshCw size={18} />
        </button>
      </div>
      <div className="sp-card">
        <div className="sp-top">
          <HardDrive size={18} /> Uploads <span>{pct.toFixed(1)}%</span>
        </div>
        <p className="sp-used">
          <strong>{size(bytes)}</strong> of {s.budget} GB budget
        </p>
        <div className="sp-bar" role="img" aria-label={pct.toFixed(1) + '% of personal budget used'}>
          {Object.keys(names).map((k, i) => (
            <i
              key={k}
              style={{
                background: colors[i],
                width: (100 * groups[k]) / Math.max(bytes, 1e9 * s.budget) + '%',
              }}
            />
          ))}
        </div>
        {warning && (
          <p className="space-alert" role="status">
            You’ve reached your {s.warning}% warning. Review older cuts first.
          </p>
        )}
        <div className="sp-legend">
          {Object.entries(names).map(([k, v], i) => (
            <div key={k}>
              <i style={{ background: colors[i] }} />
              {v}
              <b>{size(groups[k])}</b>
            </div>
          ))}
        </div>
        <small>
          {size(recent)} of these uploads arrived in the last 30 days. At that pace, allow about{' '}
          {size((recent * 365) / 30)} per year before cleanup. Bulk replacements can inflate this
          estimate.
        </small>
      </div>
      <div className="sp-card sp-ready">
        <strong>{size(sum(candidates))} ready for review</strong>
        <small>
          Previous cuts after {s.history} days, completed videos after {s.watched} days and unlinked and
          incomplete videos after 24 hours. Automatic cleanup is{' '}
          {s.autoHistory && s.autoWatched
            ? 'on for both rules'
            : s.autoHistory
              ? 'on for older cuts only'
              : s.autoWatched
                ? 'on for watched files only'
                : 'off'}
          .
        </small>
        <button className="button small" onClick={() => tab('ready')}>
          Review {candidates.length} files
        </button>
      </div>
      <Rules
        data={data}
        busy={busy}
        save={(settings) =>
          settings.autoHistory || settings.autoWatched
            ? review({ settings })
            : request({ action: 'settings', settings }, 'Rules saved')
        }
      />
      <ErrorLine text={error} />
      <div className="sp-head">
        <h2>Manage videos</h2>
        <small>Largest first</small>
      </div>
      <div className="sp-tabs">
        {Object.entries({
          all: 'All',
          history: 'Previous cuts',
          ready: 'Ready',
          short: 'Shorts',
          video: 'Long videos',
          unused: 'Unlinked',
          ...(items.some((f) => f.type === 'partial') ? { partial: 'Incomplete' } : {}),
          locked: 'Protected',
        }).map(([k, label]) => (
          <button key={k} aria-pressed={filter === k} onClick={() => tab(k)}>
            {label}
          </button>
        ))}
      </div>
      <input
        className="sp-search"
        type="search"
        aria-label="Search videos"
        placeholder="Search videos"
        value={query}
        onChange={(e) => {
          search(e.target.value)
          more(15)
          pick([])
        }}
      />
      <div className="sp-select">
        <small>
          {visible.length} files · {size(sum(visible))}
        </small>
        <button
          disabled={busy || !visible.slice(0, limit).some((f) => !f.locked)}
          onClick={() =>
            pick(
              ids.length
                ? []
                : visible
                    .slice(0, limit)
                    .filter((f) => !f.locked)
                    .slice(0, 8)
                    .map((f) => f.id),
            )
          }
        >
          {ids.length ? 'Clear selection' : 'Select up to 8'}
        </button>
      </div>
      {ids.length > 0 && (
        <button className="sp-delete" disabled={busy} onClick={() => review({})}>
          <Trash2 size={16} /> Review {ids.length} · {size(sum(selected))}
        </button>
      )}
      <div className="sp-card sp-list">
        {!visible.length && <small>No matching files. Try another filter.</small>}
        {visible.slice(0, limit).map((f) => (
          <div className="sp-row" key={f.id}>
            <input
              type="checkbox"
              aria-label={'Select ' + f.title + ' ' + describe(f)}
              checked={ids.includes(f.id)}
              disabled={busy || !!f.locked || (ids.length >= 8 && !ids.includes(f.id))}
              onChange={(e) => pick(e.target.checked ? [...ids, f.id] : ids.filter((x) => x !== f.id))}
            />
            <div>
              {f.pending || f.type === 'partial' ? (
                <b>{f.title}</b>
              ) : (
                <button
                  className="sp-preview"
                  aria-label={'Preview ' + f.title + ' ' + describe(f)}
                  onClick={() => play(f)}
                >
                  {f.title}
                </button>
              )}
              <small>
                {describe(f)} · {size(f.size)} · {date(f.created)}
                {f.archived ? ' · Archived' : ''}
              </small>
              <small>
                {f.locked ||
                  (f.pending
                    ? 'Retry incomplete cleanup'
                    : f.eligible
                      ? 'Ready for review'
                      : f.watched
                        ? 'Finished ' + date(f.watched)
                        : f.type === 'history'
                          ? 'Replaced on date shown'
                          : 'No completion recorded')}
              </small>
            </div>
            {f.post && (
              <button
                disabled={busy}
                title={f.keep ? 'Remove manual protection' : 'Protect this post and all cuts'}
                aria-label={(f.keep ? 'Unprotect ' : 'Protect ') + f.title}
                aria-pressed={f.keep}
                onClick={() =>
                  request(
                    { action: 'keep', id: f.post, keep: !f.keep },
                    f.keep ? 'Manual protection removed' : 'Post and all cuts protected',
                  )
                }
              >
                {f.keep ? <ShieldCheck size={20} /> : <Shield size={20} />}
              </button>
            )}
          </div>
        ))}
        {limit < visible.length && (
          <button className="button small" onClick={() => more(limit + 20)}>
            Show more
          </button>
        )}
      </div>
      <small>
        Tap a title to preview or download the file. Tap a shield to protect the post and all its
        versions. Remove a bookmark or pin on the post itself. Shared files stay locked.
      </small>
      {removed.length > 0 && (
        <div className="sp-card">
          <h2>Saved without video</h2>
          <small>
            Upload an edited file or copy a request for an Orbit-connected agent to create a new version
            from the saved material.
          </small>
          {removed.map((f) => (
            <div key={f.id} className="sp-recreate">
              <a href={'#post/' + f.id}>{f.title}</a>
              <div>
                <button
                  onClick={() =>
                    run(async () => {
                      await copy(
                        'Use Orbit to read post ' +
                          f.id +
                          ' and its current version. Recreate its ' +
                          (f.kind === 'short'
                            ? 'Short following the shorts guidance in orbit_posting_guide'
                            : 'long-form video') +
                          ' using the saved post, transcript and sources. Check facts and call replace_orbit_short on the same post. Preserve its links and verify playback.',
                      )
                      notify('Recreation request copied')
                    })
                  }
                >
                  <Copy size={15} /> Copy request
                </button>
                <button
                  onClick={() => modal({ type: 'compose', post: posts.find((p) => p.id === f.id) })}
                  disabled={!posts.some((p) => p.id === f.id)}
                >
                  Upload video
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
      {preview && (
        <Modal title="Preview file" onClose={() => play(null)}>
          <div className="form">
            <video
              className="sp-player"
              controls
              playsInline
              preload="metadata"
              src={'/media/' + preview.id}
            />
            <strong>{preview.title}</strong>
            <p>
              {describe(preview)} · {size(preview.size)} · {date(preview.created)}
            </p>
            <a
              className="button primary"
              href={'/media/' + preview.id}
              download={preview.title + '.' + preview.ext}
            >
              Download this file
            </a>
            {preview.post && (
              <a className="button" href={'#post/' + preview.post} onClick={() => play(null)}>
                Open current post
              </a>
            )}
          </div>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={summary ? 'Enable automatic cleanup?' : 'Remove video files?'}
          onClose={() => !busy && review(null)}
        >
          <div className="form sp-confirm">
            {summary ? (
              <p>
                When you open Orbit, it can permanently delete{' '}
                {[
                  summary.autoHistory &&
                    'previous cuts replaced at least ' + summary.history + ' days ago',
                  summary.autoWatched &&
                    'current videos last completed at least ' + summary.watched + ' days ago',
                ]
                  .filter(Boolean)
                  .join(' and ')}
                . This includes archived posts. Saved, pinned, protected and shared files stay.
              </p>
            ) : (
              <>
                <strong>
                  {selected.length} files · {size(sum(selected))}
                </strong>
                {selected.map((f) => (
                  <p key={f.id}>
                    {f.title} · {describe(f)} · {size(f.size)}
                  </p>
                ))}
              </>
            )}
            <p>
              Deletion is permanent. The post, current text, cover and sources stay. Removed cuts cannot
              be restored. A recreated video may differ from the original.
            </p>
            <button
              className="sp-delete"
              disabled={busy}
              onClick={() =>
                summary ? request({ action: 'settings', settings: summary }, 'Rules saved') : remove()
              }
            >
              {busy ? 'Working…' : summary ? 'Enable cleanup' : 'Permanently delete'}
            </button>
            <button className="button" disabled={busy} onClick={() => review(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
