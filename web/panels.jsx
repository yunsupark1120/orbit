import React from 'react'
import { ArrowUpRight, Copy, Eye, EyeOff, PanelsTopLeft, Trash2 } from 'lucide-react'
import { useOrbit, copy, useBusy, ErrorLine, IconButton } from './shared.jsx'
import { dateLabel } from '../common/profile.js'

export function AgentPanel({ panel: p }) {
  const stale = p.staleAfterHours && Date.now() - Date.parse(p.observedAt) > p.staleAfterHours * 3600000
  return (
    <section className="dash-block agent-panel">
      <div className="dash-section-head">
        <h2>{p.title}</h2>
        <a href="#agents" className="text-button">
          Manage
        </a>
      </div>
      <p>{p.summary}</p>
      {!!p.rows?.length && (
        <dl>
          {p.rows.map((r, i) => (
            <div key={i}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <small>
        {p.agent} · {dateLabel(p.observedAt)}
      </small>
      {(p.disconnected || stale) && (
        <small className="stale">
          {p.disconnected ? 'Connection inactive' : 'Waiting for an update'}
        </small>
      )}
      {p.source && (
        <a href={p.source} target="_blank" rel="noopener noreferrer" className="text-button">
          {new URL(p.source).hostname} <ArrowUpRight size={14} />
        </a>
      )}
    </section>
  )
}
export function ManagePanels() {
  const { panels, widgets, modal, mutate, update, notify } = useOrbit()
  const { run, busy, error } = useBusy()
  const change = (p, remove) =>
    run(async () => {
      if (
        remove &&
        !window.confirm(
          'Remove this panel? A future report may create it again. To keep it off your dashboard, hide it instead.',
        )
      )
        return
      const result = await mutate('/api/panels', {
        method: remove ? 'DELETE' : 'PATCH',
        data: { id: p.id, version: p.version, hidden: !p.hidden },
      })
      update(result)
      notify(remove ? 'Panel removed' : p.hidden ? 'Panel visible' : 'Panel hidden')
    })
  const prompt =
    'Use the connected Orbit tools to update a dashboard panel. First call read_orbit_panels. Use report_orbit_panel with a stable key, short title, useful summary, up to six label and value pairs, and the original observation time with its UTC offset. Use only evidence I authorized. Keep secrets out of the panel. Ask me which data to use if unclear. Verify the returned key and version.'
  return (
    <section className="connect-panel panel-list">
      <h2>
        <PanelsTopLeft size={20} />
        Agent panels
      </h2>
      <p>
        Let an agent maintain a small report, such as a reading queue or release checklist. Grant panel
        access and tell it what to track. Each update replaces its previous report.
      </p>
      <div className="welcome-actions">
        <button
          className="button small"
          onClick={() =>
            copy(prompt).then(
              () => notify('Panel prompt copied'),
              (e) => notify(e.message, true),
            )
          }
        >
          <Copy size={16} />
          Copy panel prompt
        </button>
        <button className="text-button" onClick={() => modal({ type: 'customize' })}>
          {widgets.layout.value.dashboard.includes('panels')
            ? 'Arrange modules'
            : 'Show module on Dashboard'}
        </button>
      </div>
      {panels.map((p) => (
        <div className="connection" key={p.id}>
          <div>
            <strong>{p.title}</strong>
            <small>
              {p.agent} · {p.key} · {p.hidden ? 'Hidden' : 'Visible'}
            </small>
          </div>
          <div className="panel-actions">
            <IconButton
              label={(p.hidden ? 'Show ' : 'Hide ') + p.title}
              disabled={busy}
              onClick={() => change(p, false)}
            >
              {p.hidden ? <Eye size={17} /> : <EyeOff size={17} />}
            </IconButton>
            <IconButton label={'Remove ' + p.title} disabled={busy} onClick={() => change(p, true)}>
              <Trash2 size={17} />
            </IconButton>
          </div>
        </div>
      ))}
      <ErrorLine text={error} />
    </section>
  )
}
