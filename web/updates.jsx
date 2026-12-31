import React, { useEffect, useState } from 'react'
import { Sparkles, X, History } from 'lucide-react'
import { useOrbit, IconButton } from './shared.jsx'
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
