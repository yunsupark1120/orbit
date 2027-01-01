import React, { useEffect, useState } from 'react'
import { Sparkles, X, History } from 'lucide-react'
import { useOrbit, IconButton, api } from './shared.jsx'
import releases from '../common/releases.json'
import { version } from '../package.json'

const key = 'orbit:updates:seen'
const format = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
function Stamp({ entry }) {
  return <time dateTime={entry.date}>{format.format(new Date(entry.date))}</time>
}
function seen() {
  try {
    localStorage.setItem(key, version)
  } catch {}
}
export function UpdateNotice() {
  const { go } = useOrbit()
  const [show, set] = useState(() => {
    try {
      return localStorage.getItem(key) !== version
    } catch {
      return true
    }
  })
  if (!show) return null
  return (
    <div className="release-strip">
      <button onClick={() => go('updates')}>
        <Sparkles size={18} />
        <span>
          <b>What’s new</b> · {releases[0].title}
        </span>
      </button>
      <IconButton
        label="Dismiss update"
        onClick={() => {
          seen()
          set(false)
        }}
      >
        <X size={16} />
      </IconButton>
    </div>
  )
}
const guide = 'https://github.com/yunsupark1120/orbit/blob/main/docs/cloudflare.md#one-click-updates'
function ReleaseUpdate() {
  const [data, setData] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [live, setLive] = useState('')
  async function check(approval) {
    if (busy) return
    setBusy(approval ? 'Updating…' : 'Checking…')
    setError('')
    try {
      const next = await api('/api/release-update', { data: approval })
      if (next.installed && next.installed !== version) setLive(next.installed)
      setData(next)
    } catch (e) {
      setError(e.message)
      setData(null)
    } finally {
      setBusy('')
    }
  }
  useEffect(() => {
    check()
  }, [])
  const state = data?.state
  useEffect(() => {
    if (state !== 'building' || live) return
    let active = true,
      attempts = 0
    const timer = setInterval(async () => {
      if (++attempts >= 24) clearInterval(timer)
      if (document.hidden) return
      try {
        const r = await api('/api/changes')
        if (active && r.appVersion === data.version) setLive(r.appVersion)
      } catch {}
    }, 10000)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [state, data, live])
  if (state === 'external' || (!data && !error && !busy)) return null
  const ready = state === 'ready'
  const source = data?.repo ? 'https://github.com/' + data.repo : ''
  return (
    <section className="orbit-release" aria-label="Software updates">
      <div aria-live="polite">
        <strong>
          {live
            ? 'Orbit v' + live + ' is live'
            : busy ||
              error ||
              {
                setup: 'One-click updates',
                development: 'Development build',
                current: 'You’re up to date',
                ready: 'Orbit v' + data?.version + ' is available',
                review: 'Review changes before updating',
                manual: 'Manual update needed',
                building: 'Waiting for Cloudflare',
              }[state]}
        </strong>
        {!live && state === 'current' && (
          <p>
            {data.repo} · {data.branch}
          </p>
        )}
        {!live && error && (
          <p>
            <a href={guide} target="_blank" rel="noreferrer">
              Check update settings
            </a>
          </p>
        )}
        {!live && state === 'setup' && (
          <p>
            Connect your GitHub copy once in Cloudflare to install stable releases here.{' '}
            <a href={guide} target="_blank" rel="noreferrer">
              Set up updates
            </a>
          </p>
        )}
        {!live && state === 'development' && <p>Use a stable release for one-click updates.</p>}
        {!live && ready && (
          <p>
            Update {data.count} files on {data.repo} · {data.branch}. Your data stays in the existing
            Worker.{' '}
            <a
              href={'https://github.com/yunsupark1120/orbit/releases/tag/v' + data.version}
              target="_blank"
              rel="noreferrer"
            >
              Release notes
            </a>
          </p>
        )}
        {!live && state === 'review' && (
          <>
            <p>
              Local edits or protected files need review. Nothing was written.{' '}
              <a href={guide} target="_blank" rel="noreferrer">
                Update safely
              </a>
            </p>
            <details>
              <summary>View affected files ({data.files.length})</summary>
              {data.files.map((f) => (
                <div key={f}>
                  <code>{f}</code>
                </div>
              ))}
            </details>
          </>
        )}
        {!live && state === 'manual' && (
          <p>
            This release needs a larger change or your branch is partly updated.{' '}
            <a href={guide} target="_blank" rel="noreferrer">
              Review the update guide
            </a>
          </p>
        )}
        {!live && state === 'building' && (
          <p>
            Version {data.version} is in{' '}
            <a href={source + '/commit/' + data.commit} target="_blank" rel="noreferrer">
              your repository
            </a>
            . Check Workers Builds if it hasn’t gone live after a few minutes.
          </p>
        )}
      </div>
      <div className="release-actions">
        {live ? (
          <button className="button primary small" onClick={() => window.location.reload()}>
            Reload Orbit
          </button>
        ) : (
          <>
            {ready && (
              <button
                className="button primary small"
                disabled={!!busy}
                onClick={() => check(data.proposal)}
              >
                Update to v{data.version}
              </button>
            )}
            {!busy && state !== 'development' && (
              <button className="text-button" onClick={() => check()}>
                {error ? 'Retry' : 'Check again'}
              </button>
            )}
          </>
        )}
      </div>
    </section>
  )
}
export function Updates() {
  const { go } = useOrbit()
  useEffect(seen, [])
  return (
    <section className="version-log">
      <header>
        <div className="version-mark">
          <History size={21} />
        </div>
        <div>
          <h1>What’s new</h1>
          <p>Version history · Times shown on this device</p>
        </div>
      </header>
      <ReleaseUpdate />
      <ol>
        {releases.map((entry, i) => (
          <li key={entry.version}>
            <div className="version-meta">
              <strong>v{entry.version}</strong>
              <span>{entry.version.includes('-') ? 'Development' : 'Stable'}</span>
              {i === 0 && <b>Current</b>}
            </div>
            <div className="version-date">
              {i === 0 ? 'Updated ' : ''}
              <Stamp entry={entry} />
            </div>
            <h2>{entry.title}</h2>
            <ul>
              {entry.changes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
            {i === 0 && entry.link && (
              <button className="button primary small" onClick={() => go(entry.link.route)}>
                {entry.link.label}
              </button>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}
