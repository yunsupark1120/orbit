import React, { useState, useSyncExternalStore } from 'react'
import { Check, ChevronRight, Copy, Download, LockKeyhole, MonitorSmartphone } from 'lucide-react'
import { Modal, copy, useOrbit } from './shared.jsx'
import { installation } from './installation.js'

const app = installation(window)
const useStatus = () => useSyncExternalStore(app.subscribe, app.snapshot)
const android = /Android/i.test(navigator.userAgent)
const ios =
  /iP(ad|hone|od)/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
const embedded =
  window.top !== window || /; wv\)|\bFBAN\b|Instagram|\bGSA\/|ChatGPT\//i.test(navigator.userAgent)

export function InstallSetting() {
  const status = useStatus()
  const { modal } = useOrbit()
  if (status === 'installed') return null
  return (
    <button onClick={() => modal({ type: 'install' })}>
      <MonitorSmartphone />
      <span>
        Install Orbit
        <small>{android || ios ? 'Open from your home screen' : 'Open Orbit in its own window'}</small>
      </span>
      <ChevronRight />
    </button>
  )
}

function ManualSteps({ status }) {
  const [copied, setCopied] = useState('')
  const url = window.location.origin + '/#install'
  async function copyLink() {
    try {
      await copy(url)
      setCopied('done')
    } catch {
      setCopied('manual')
    }
  }
  return (
    <>
      {status === 'dismissed' && <p>Installation canceled. You can try again from the browser menu.</p>}
      {status === 'failed' && <p>The install prompt closed. Try the browser menu instead.</p>}
      {embedded ? (
        <p>Copy this link into a regular {ios ? 'Safari' : 'Chrome'} tab and sign in to open Orbit.</p>
      ) : ios ? (
        <ol>
          <li>
            Open this page in Safari and tap <strong>Share</strong>.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>.
          </li>
          <li>
            Keep <strong>Open as Web App</strong> on if shown, then tap <strong>Add</strong>.
          </li>
        </ol>
      ) : android ? (
        <>
          <ol>
            <li>
              In a regular Chrome tab, tap the <strong>⋮</strong> menu.
            </li>
            <li>
              Choose <strong>Add to Home screen</strong>, then <strong>Install</strong>.
            </li>
          </ol>
          <p className="hint">
            If Install is dimmed, tap this page once and leave it open for 30 seconds. An install button
            will appear here when Chrome is ready.
          </p>
        </>
      ) : (
        <p>
          In Chrome or Edge, choose the install icon in the address bar. On a Mac using Safari, choose{' '}
          <strong>File</strong> and <strong>Add to Dock</strong>.
        </p>
      )}
      {status === 'restricted' && (
        <p className="hint">
          This browser restricted app setup. Use a regular tab with site data enabled.
        </p>
      )}
      <button className="button" type="button" onClick={copyLink}>
        {copied === 'done' ? <Check size={18} /> : <Copy size={18} />}
        {copied === 'done' ? 'Link copied' : 'Copy install link'}
      </button>
      {copied === 'manual' && <p className="install-url">{url}</p>}
    </>
  )
}

export function InstallDialog({ onClose }) {
  const { page } = useOrbit()
  const status = useStatus()
  const complete = status === 'installed' || status === 'accepted'
  function done() {
    onClose()
    if (page === 'install') window.location.replace('#dashboard')
  }
  return (
    <Modal title={complete ? 'Orbit' : 'Install Orbit'} onClose={done} className="install-dialog">
      <div className="form">
        <div className="install-identity">
          <img src="/icons/orbit-192.png" alt="" width={68} height={68} />
          <div>
            <strong>Orbit</strong>
            <span>
              <LockKeyhole size={14} /> Private workspace
            </span>
          </div>
        </div>
        <div className="install-instructions" aria-live="polite">
          {complete ? (
            <>
              <p>
                {status === 'installed'
                  ? 'Orbit is installed on this device.'
                  : 'Installation requested. Look for Orbit in your apps when it finishes.'}
              </p>
              <button className="button primary" onClick={done}>
                Back to Orbit
              </button>
            </>
          ) : status === 'ready' || status === 'prompting' ? (
            <>
              <p>
                {android ? 'Open Orbit from your home screen.' : 'Open Orbit in its own window.'} Your
                feed stays in the cloud and requires an internet connection.
              </p>
              <button className="button primary" disabled={status === 'prompting'} onClick={app.prompt}>
                <Download size={18} />
                {status === 'prompting' ? 'Waiting for confirmation…' : 'Install Orbit'}
              </button>
            </>
          ) : (
            <ManualSteps status={status} />
          )}
          {android && (
            <p className="hint">
              When Android lists Orbit under Share, choose it to review a link or selected text before
              saving it in your library.
            </p>
          )}
        </div>
      </div>
    </Modal>
  )
}
