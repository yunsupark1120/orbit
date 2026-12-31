import { profile } from '../common/profile.js'
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react'
import {
  Bell,
  BellOff,
  CheckCheck,
  Settings,
  ChevronRight,
  ArrowLeft,
  Smartphone,
  BookOpen,
  Clapperboard,
  PlaySquare,
  MessageCircle,
  Folder,
  CalendarDays,
  Gauge,
  HardDrive,
  Newspaper,
} from 'lucide-react'
import { api, relative, useOrbit, useBusy, ErrorLine } from './shared.jsx'
import { categories, silent } from '../common/alerts.js'
const icons = {
  note: BookOpen,
  briefing: Newspaper,
  short: Clapperboard,
  video: PlaySquare,
  reply: MessageCircle,
  comment: MessageCircle,
  group: MessageCircle,
  project: Folder,
  dates: CalendarDays,
  usage: Gauge,
  storage: HardDrive,
}
const Alerts = React.createContext(null)
const call = (action, args = {}) => api('/api/alerts', { data: { action, ...args } })
const subscriptionInfo = (sub) => ({ endpoint: sub.endpoint, keys: sub.toJSON?.().keys })
export function NotificationProvider({ children }) {
  const { page, param, revision } = useOrbit()
  const [data, set] = useState(null),
    [error, fail] = useState(''),
    seq = useRef(0),
    writing = useRef(0)
  const sync = useCallback(async (action = 'list', args = {}) => {
    // Saves and read receipts already return the whole inbox. A background
    // refresh during a write would invalidate that response with stale data.
    const write = action !== 'list' && action !== 'refresh'
    if (!write && writing.current) return null
    if (write) writing.current++
    const id = ++seq.current
    try {
      const r = await call(action, args)
      if (seq.current === id) {
        set(r)
        fail('')
      }
      return r
    } catch (e) {
      if (seq.current === id) fail(e.message)
      return null
    } finally {
      if (write) writing.current--
    }
  }, [])
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) sync('refresh')
    }
    function message(e) {
      if (e.data?.type === 'orbit-open-inbox') {
        location.hash = e.data.target || 'notifications'
        refresh()
      }
    }
    refresh()
    const timer = setInterval(refresh, page === 'notifications' ? 30000 : 120000)
    document.addEventListener('visibilitychange', refresh)
    navigator.serviceWorker?.addEventListener?.('message', message)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      navigator.serviceWorker?.removeEventListener?.('message', message)
    }
  }, [page, param, revision, sync])
  useEffect(() => {
    if (!navigator.serviceWorker || window.Notification?.permission !== 'granted') return
    registration()
      .then((r) => r.pushManager.getSubscription())
      .then((sub) => {
        if (sub?.toJSON?.().keys) return call('device', subscriptionInfo(sub))
      })
      .catch(() => {})
  }, [])
  const unread = data?.items.filter((n) => !n.seen) || []
  return <Alerts.Provider value={{ data, unread, sync, error }}>{children}</Alerts.Provider>
}
export function NotificationBell() {
  const { unread } = useContext(Alerts)
  const { go } = useOrbit()
  return (
    <button
      className="icon-btn alert-bell"
      aria-label={'Notifications, ' + unread.length + ' unread'}
      onClick={() => go('notifications')}
    >
      <Bell size={21} />
      {unread.length > 0 && <span>{unread.length > 99 ? '99+' : unread.length}</span>}
    </button>
  )
}
function Switch({ label, on, change, disabled, detail }) {
  return (
    <button
      className="al-switch"
      role="switch"
      aria-label={label}
      aria-checked={on}
      disabled={disabled}
      onClick={() => change(!on)}
    >
      <span>
        {label}
        {detail && <small>{detail}</small>}
      </span>
      <i />
    </button>
  )
}
const registration = () =>
  Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) =>
      setTimeout(
        () => reject(Error('Reopen Orbit in your browser to finish setting up notifications.')),
        8000,
      ),
    ),
  ])
function Phone({ compact = false, settings }) {
  const { run, busy, error } = useBusy()
  const [last, receipt] = useState(null)
  const [status, set] = useState('checking'),
    [message, note] = useState('')
  const supported = !!(
    navigator.serviceWorker &&
    window.PushManager &&
    window.Notification &&
    window.isSecureContext &&
    window.top === window
  )
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const android = /Android/.test(navigator.userAgent)
  const check = useCallback(async () => {
    if (!supported) return set('unsupported')
    if (window.Notification.permission === 'denied') return set('blocked')
    if (window.Notification.permission !== 'granted') return set('off')
    try {
      const sub = await (await registration()).pushManager.getSubscription()
      if (!sub) return set('off')
      const result = await call('device', subscriptionInfo(sub))
      receipt(result.last)
      set(result.registered ? 'on' : 'missing')
    } catch {
      set('unknown')
    }
  }, [supported])
  useEffect(() => {
    check()
    const resume = () => {
      if (!document.hidden) check()
    }
    document.addEventListener('visibilitychange', resume)
    return () => document.removeEventListener('visibilitychange', resume)
  }, [check])
  const enable = () =>
    run(async () => {
      note('')
      const permission =
        window.Notification.permission === 'granted'
          ? 'granted'
          : await window.Notification.requestPermission()
      if (permission !== 'granted') {
        set(permission === 'denied' ? 'blocked' : 'off')
        throw Error('Allow notifications for Orbit in your browser to finish setup.')
      }
      const r = await registration()
      const { publicKey } = await call('key')
      const key = Uint8Array.from(
        atob(publicKey.replace(/-/g, '+').replace(/_/g, '/').padEnd(88, '=')),
        (c) => c.charCodeAt(0),
      )
      let sub = await r.pushManager.getSubscription()
      const old = sub?.options?.applicationServerKey
      if (
        sub &&
        old &&
        (old.byteLength !== key.length || new Uint8Array(old).some((b, i) => b !== key[i]))
      ) {
        await sub.unsubscribe()
        sub = null
      }
      if (!sub)
        sub = await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      await call('subscribe', subscriptionInfo(sub))
      await check()
      note('Tap Send test to check delivery from Orbit.')
    })
  const disable = () =>
    run(async () => {
      const sub = await (await registration()).pushManager.getSubscription()
      if (sub) {
        await call('unsubscribe', { endpoint: sub.endpoint })
        await sub.unsubscribe()
      }
      set('off')
      note('')
    })
  const test = (local) =>
    run(async () => {
      note('')
      const r = await registration()
      if (local) {
        await r.showNotification('Orbit', {
          body: 'Device notification test',
          tag: 'orbit-device-test',
        })
        note('If no alert appeared, check your phone’s notification permissions and Do Not Disturb.')
        return
      }
      const sub = await r.pushManager.getSubscription()
      if (!sub) {
        set('off')
        throw Error('Please enable notifications again.')
      }
      try {
        await call('test', { endpoint: sub.endpoint })
      } catch (e) {
        await check()
        throw e
      }
      note('Your push service accepted the test. If nothing arrived, try the device-only test below.')
    })
  const on = status === 'on'
  const blocked = status === 'blocked'
  const unsupported = status === 'unsupported'
  const ready = ['off', 'missing'].includes(status)
  const label = {
    checking: 'Checking this device…',
    blocked: 'Notifications blocked',
    unsupported: 'Inbox only in this browser',
    unknown: 'Couldn’t verify push',
    on: 'Push connected',
    off: 'Inbox only',
    missing: 'Reconnect push',
  }[status]
  const help = android
    ? 'In Chrome, open Site settings → Notifications and allow Orbit. In Android Settings → Apps, allow notifications for Chrome and the installed Orbit app.'
    : iphone
      ? 'Open Orbit from your Home Screen and allow notifications in iPhone Settings → Notifications → Orbit.'
      : 'Allow Orbit in your browser’s site permissions and enable browser notifications in system settings.'
  if (compact && (!settings.enabled || status === 'checking')) return null
  return (
    <section className={'al-panel al-device' + (compact ? ' compact' : '')}>
      <h2>
        <Smartphone size={18} />
        {label}
      </h2>
      {unsupported ? (
        <p>
          {iphone
            ? 'Use Safari → Share → Add to Home Screen, then open Orbit from its icon.'
            : 'Open Orbit directly in Chrome or the installed app. This browser doesn’t offer Web Push here.'}
        </p>
      ) : blocked ? (
        <p>{help}</p>
      ) : ready ? (
        <p>Enable push here to receive alerts on this device while Orbit is closed.</p>
      ) : on && !compact ? (
        <p>
          Connected on this device.{' '}
          {settings.previews ? 'Previews are on.' : 'Notification content is hidden.'}
        </p>
      ) : null}
      {on && !compact && last && (
        <small>
          Last automatic update · {new Date(last.at).toLocaleString()} ·{' '}
          {last.accepted
            ? 'Accepted by push service'
            : last.status > 0
              ? 'Rejected by push service (' + last.status + ')'
              : 'Could not send'}
        </small>
      )}
      {on && (!settings.enabled || silent(settings, Date.now())) && (
        <small>
          {!settings.enabled
            ? 'Turn on Receive notifications to resume alerts.'
            : 'Quiet hours are active. Only tests will alert this device.'}
        </small>
      )}
      <div className="al-actions">
        {ready && (
          <button
            className="button primary small"
            disabled={busy || !settings.enabled}
            onClick={enable}
          >
            {status === 'missing' ? 'Reconnect this device' : 'Enable on this device'}
          </button>
        )}
        {on && !compact && (
          <>
            <button className="button primary small" disabled={busy} onClick={() => test(false)}>
              Send test
            </button>
            <button className="button small" disabled={busy} onClick={disable}>
              Disable on this device
            </button>
          </>
        )}
        {(blocked || status === 'unknown') && (
          <button className="button small" disabled={busy} onClick={() => run(check)}>
            Check again
          </button>
        )}
        {compact && on && <a href="#notifications/settings">Test delivery →</a>}
      </div>
      {message && <small role="status">{message}</small>}
      <ErrorLine text={error} />
      {!compact && supported && !blocked && (
        <details>
          <summary>Not getting alerts?</summary>
          <p>{help}</p>
          {on && (
            <button className="button small" disabled={busy} onClick={() => test(true)}>
              Device-only test
            </button>
          )}
          <p>
            If only the device test works, disable push here, then enable it again and tap Send test.
          </p>
        </details>
      )}
    </section>
  )
}
function Preferences({ settings: s, sync }) {
  const [saving, set] = useState(false)
  const save = async (changes) => {
    set(true)
    await sync('save', { changes })
    set(false)
  }
  const toggle = (k, label, detail) => (
    <Switch
      key={k}
      label={label}
      on={s[k]}
      disabled={saving || (k !== 'enabled' && !s.enabled)}
      change={(v) => save({ [k]: v })}
      detail={detail}
    />
  )
  return (
    <>
      <section className="al-panel">
        {toggle(
          'enabled',
          'Receive notifications',
          'Applies to your inbox and all connected devices. Changes save automatically.',
        )}
      </section>
      <Phone settings={s} />
      <section className="al-panel">
        {toggle(
          'previews',
          'Show notification previews',
          'Show titles and short excerpts on connected devices. These may appear on your lock screen. Turn off for generic alerts.',
        )}
      </section>
      <section className="al-panel">
        <h2>New content</h2>
        {['briefing', 'note', 'short', 'video'].map((k) => toggle(k, categories[k]))}
        <small>New posts from your agents. Your own uploads and edits stay quiet.</small>
      </section>
      <section className="al-panel">
        <h2>Activity & reminders</h2>
        {['reply', 'comment', 'group', 'project', 'usage', 'storage', 'dates'].map((k) =>
          toggle(k, categories[k]),
        )}
        {s.dates && (
          <label className="al-option">
            Remind me
            <select
              value={s.lead}
              disabled={saving || !s.enabled}
              onChange={(e) => save({ lead: Number(e.target.value) })}
            >
              <option value="0">On the day</option>
              {[1, 3, 7].map((n) => (
                <option key={n} value={n}>
                  {n} day{n === 1 ? '' : 's'} before + on the day
                </option>
              ))}
            </select>
          </label>
        )}
        <small>
          Agent activity arrives as it happens. Orbit checks upcoming dates and storage when you open
          the app and while it’s active. Dates use {profile.timeZone}.
        </small>
      </section>
      <section className="al-panel">
        {toggle(
          'quiet',
          'Quiet hours',
          'Pause device alerts during these hours. Your inbox still updates.',
        )}
        {s.quiet && (
          <div className="al-times">
            {['start', 'end'].map((k) => (
              <label key={k}>
                {k === 'start' ? 'From' : 'Until'} · {profile.timeZone}
                <input
                  type="time"
                  value={s[k]}
                  disabled={saving || !s.enabled}
                  onChange={(e) => e.target.value && save({ [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
        )}
      </section>
    </>
  )
}
export function NotificationPage({ settings }) {
  const { data, unread, error, sync } = useContext(Alerts)
  const { go, load } = useOrbit()
  const [only, filter] = useState(false)
  const items = only ? unread : data?.items || []
  const enabled = data?.settings.enabled
  return (
    <div className="al-page">
      <div className="al-head">
        {settings && (
          <button
            className="icon-btn"
            aria-label="Back to notifications"
            onClick={() => go('notifications')}
          >
            <ArrowLeft size={21} />
          </button>
        )}
        <h1>{settings ? 'Notification settings' : 'Notifications'}</h1>
        {!settings && (
          <button
            className="icon-btn"
            aria-label="Notification settings"
            onClick={() => go('notifications/settings')}
          >
            <Settings size={21} />
          </button>
        )}
      </div>
      <ErrorLine text={error} />
      {error && (
        <button className="button small" onClick={() => sync()}>
          Retry
        </button>
      )}
      {data ? (
        settings ? (
          <Preferences settings={data.settings} sync={sync} />
        ) : (
          <>
            <Phone compact settings={data.settings} />
            <div className="al-filters">
              <button aria-pressed={!only} onClick={() => filter(false)}>
                All
              </button>
              <button aria-pressed={only} onClick={() => filter(true)}>
                Unread · {unread.length}
              </button>
              {unread.length > 0 && (
                <button onClick={() => sync('readAll', { ids: unread.map((n) => n.id) })}>
                  <CheckCheck size={17} /> Mark all read
                </button>
              )}
            </div>
            {!enabled && <p>New notifications are paused.</p>}
            <div className="al-panel">
              {items.map((n) => {
                const Icon = icons[n.category] || Bell
                return (
                  <button
                    key={n.id}
                    className={'al-item' + (n.seen ? '' : ' fresh')}
                    onClick={async () => {
                      if (!n.seen) await sync('read', { id: n.id })
                      load(true)
                      go(n.target)
                    }}
                  >
                    <i>
                      <Icon size={20} />
                    </i>
                    <span>
                      <small>
                        {categories[n.category]} · {relative(n.created)}
                      </small>
                      <b>{n.title}</b>
                    </span>
                    {!n.seen && <em aria-label="Unread" />}
                    <ChevronRight size={17} />
                  </button>
                )
              })}
              {!items.length && (
                <div className="al-empty">
                  {enabled ? <Bell size={30} /> : <BellOff size={30} />}
                  <h2>{only ? 'All caught up' : 'No notifications yet'}</h2>
                  <p>Choose which updates you want to see here.</p>
                  <button className="button small" onClick={() => go('notifications/settings')}>
                    Choose notifications
                  </button>
                </div>
              )}
            </div>
            {items.length > 0 && <small>Orbit keeps the latest 100 notifications.</small>}
          </>
        )
      ) : (
        !error && <p>Loading notifications…</p>
      )}
    </div>
  )
}
