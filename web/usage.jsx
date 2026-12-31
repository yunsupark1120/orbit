import React, { useState } from 'react'
import { Plus, Gauge, Pencil, Trash2, TimerReset } from 'lucide-react'
import {
  useOrbit,
  Modal,
  Submit,
  ErrorLine,
  SectionHead,
  Tabs,
  IconButton,
  useBusy,
} from './shared.jsx'
import { dateLabel } from '../common/profile.js'

function Counter({ counter: c, summary = false }) {
  const { modal, update, mutate, notify } = useOrbit()
  const { busy, run, error } = useBusy()
  const percent = Math.round((c.remaining / c.allowance) * 100)
  const expired = c.resetAt && Date.parse(c.resetAt) <= Date.now()
  const remove = () =>
    run(async () => {
      if (!window.confirm('Remove this reading? A connected agent can report it again.')) return
      update({
        usage: await mutate('/api/usage', {
          method: 'DELETE',
          data: { owner: c.owner, name: c.name, observedAt: c.observedAt },
        }),
      })
      notify('Reading removed')
    })
  return (
    <div className="reading">
      <div className="reading-title">
        <strong>{c.name}</strong>
        <span>{expired ? 'Needs update' : percent + '% left'}</span>
        {!summary && c.owner === 'owner' && (
          <IconButton
            label={'Update ' + c.name}
            onClick={() => modal({ type: 'usageRecord', counter: c })}
          >
            <Pencil size={15} />
          </IconButton>
        )}
        {!summary && (
          <IconButton label={'Delete ' + c.name} disabled={busy} onClick={remove}>
            <Trash2 size={15} />
          </IconButton>
        )}
      </div>
      {!expired && (
        <progress max={c.allowance} value={c.remaining} aria-label={c.name + ' remaining'} />
      )}
      <small>
        {c.remaining.toLocaleString()} of {c.allowance.toLocaleString()} {c.unit} · {c.reporter}
      </small>
      {c.resetAt && (
        <small>
          <TimerReset size={14} />
          {expired ? 'Reset passed' : 'Resets'} · {dateLabel(c.resetAt)}
        </small>
      )}
      <small>Observed {dateLabel(c.observedAt)}</small>
      <ErrorLine text={error} />
    </div>
  )
}
export function UsageSummary() {
  const { usage } = useOrbit()
  return (
    <section className="dash-block">
      <div className="dash-section-head">
        <h2>
          <a href="#usage">Usage</a>
        </h2>
        <a className="text-button" href="#usage">
          View all
        </a>
      </div>
      {!usage.counters.length && (
        <a className="text-button" href="#usage">
          Add your first counter
        </a>
      )}
      {usage.counters.slice(0, 3).map((c) => (
        <Counter key={c.owner + '/' + c.name} counter={c} summary />
      ))}
    </section>
  )
}
export function UsagePage() {
  const { usage, modal } = useOrbit()
  const [order, pick] = useState('recent')
  const readings = usage.counters.slice()
  if (order === 'reset')
    readings.sort((a, b) => (Date.parse(a.resetAt) || Infinity) - (Date.parse(b.resetAt) || Infinity))
  if (order === 'low') readings.sort((a, b) => a.remaining / a.allowance - b.remaining / b.allowance)
  if (order === 'recent') readings.sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
  return (
    <div className="usage-page">
      <SectionHead name="Usage">
        <button className="button small" onClick={() => modal({ type: 'usageRecord' })}>
          <Plus size={17} />
          Add reading
        </button>
      </SectionHead>
      <p className="hint">
        Track an allowance in any unit. These readings come from you or a connected agent. They do not
        change spending limits or query providers.
      </p>
      {readings.length > 1 && (
        <Tabs
          className="orbit-pills"
          label="Sort readings"
          items={[
            ['recent', 'Recent'],
            ['reset', 'Reset date'],
            ['low', 'Lowest left'],
          ]}
          value={order}
          onPick={pick}
        />
      )}
      <div className="reading-grid">
        {readings.map((c) => (
          <Counter key={c.owner + '/' + c.name} counter={c} />
        ))}
      </div>
      <section className="connect-panel">
        <h2>
          <Gauge size={20} />
          Let your agent report usage
        </h2>
        <p>
          Give a dedicated connection the usage permission. Ask it to call{' '}
          <code>orbit_usage_guide</code> and send confirmed readings with the original observation and
          reset times.
        </p>
        <a href="#agents" className="text-button">
          Manage agents →
        </a>
      </section>
    </div>
  )
}
const inputDate = (instant) => {
  const d = new Date(instant)
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}
export function UsageRecord({ counter: c, onClose }) {
  const { mutate, update, notify } = useOrbit()
  const { busy, run, error } = useBusy()
  const save = (e) => {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget))
    data.allowance = Number(data.allowance)
    data.remaining = Number(data.remaining)
    data.observedAt = new Date().toISOString()
    if (data.resetAt) data.resetAt = new Date(data.resetAt).toISOString()
    run(async () => {
      update({ usage: await mutate('/api/usage', { data }) })
      onClose()
      notify('Reading saved')
    })
  }
  return (
    <Modal title={c ? 'Update reading' : 'Add reading'} onClose={onClose}>
      <form className="form setup-form" onSubmit={save}>
        <label>
          Counter name
          <input
            name="name"
            defaultValue={c?.name}
            readOnly={!!c}
            maxLength={60}
            placeholder="Build minutes"
            required
          />
        </label>
        <label>
          Unit
          <input
            name="unit"
            defaultValue={c?.unit}
            maxLength={24}
            placeholder="minutes, requests or %"
            required
          />
        </label>
        <div className="pair">
          <label>
            Remaining
            <input
              name="remaining"
              defaultValue={c?.remaining}
              type="number"
              min="0"
              step="any"
              required
            />
          </label>
          <label>
            Allowance
            <input
              name="allowance"
              type="number"
              defaultValue={c?.allowance || 100}
              min="0"
              step="any"
              required
            />
          </label>
        </div>
        <label>
          Next reset (optional)
          <input
            name="resetAt"
            type="datetime-local"
            defaultValue={c?.resetAt && Date.parse(c.resetAt) > Date.now() ? inputDate(c.resetAt) : ''}
          />
        </label>
        <p className="hint">
          Enter the reset in your device time zone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
          Saving records a reading for now.
        </p>
        <ErrorLine text={error} />
        <Submit busy={busy}>Save reading</Submit>
      </form>
    </Modal>
  )
}
