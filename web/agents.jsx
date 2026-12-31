import { ManagePanels } from './panels.jsx'
import React, { useState, useEffect, useCallback } from 'react'
import {
  Cable,
  Check,
  ChevronRight,
  Copy,
  FileText,
  KeyRound,
  Link2,
  RefreshCw,
  Settings2,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import {
  useOrbit,
  api,
  copy,
  Modal,
  Submit,
  useBusy,
  ErrorLine,
  Tabs,
  SectionHead,
  IconButton,
} from './shared.jsx'
import { profile, configure, accents, dateLabel } from '../common/profile.js'
import { permissions, defaultScopes, roles } from '../common/permissions.js'

export function applyProfile(data) {
  configure(data)
  const colors = accents[profile.accent]
  ;['--purple', '--deep', '--tint', '--focus'].forEach((name, i) =>
    document.documentElement.style.setProperty(name, colors[i === 3 ? 0 : i]),
  )
  const title = document.title.split(' · ')[0]
  document.title = title + ' · ' + profile.name
}
const zones = [
  ...new Set([
    'UTC',
    ...(Intl.supportedValuesOf?.('timeZone') || []),
    Intl.DateTimeFormat().resolvedOptions().timeZone,
  ]),
]
export function WorkspaceDialog({ onClose }) {
  const { update, mutate, notify } = useOrbit()
  const [p, set] = useState({ ...profile, topics: profile.topics.join(', ') })
  const { run, busy, error } = useBusy()
  const change = (k, v) => set((f) => ({ ...f, [k]: v }))
  const field = (key, label, length, props = {}) => (
    <label>
      {label}
      <input
        maxLength={length}
        value={p[key]}
        onChange={(e) => change(key, e.target.value)}
        {...props}
      />
    </label>
  )
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone
  function save(e) {
    e.preventDefault()
    run(async () => {
      const result = await mutate('/api/profile', {
        method: 'PUT',
        data: {
          ...p,
          topics: p.topics
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        },
      })
      update(result)
      onClose()
      notify('Workspace saved')
    })
  }
  return (
    <Modal title="Workspace" onClose={onClose}>
      <form className="form setup-form" onSubmit={save}>
        <div className="pair">
          {field('name', 'App name', 32, { required: true })}
          {field('displayName', 'Profile label', 60, { required: true })}
        </div>
        <div className="tint-picker">
          <strong>Accent</strong>
          {Object.entries(accents).map(([key, [color]]) => (
            <button
              key={key}
              type="button"
              aria-label={key + ' accent'}
              aria-pressed={key === p.accent}
              style={{ background: color }}
              onClick={() => change('accent', key)}
            >
              {p.accent === key && <Check size={17} />}
            </button>
          ))}
        </div>
        {field('timeZone', 'Time zone', 80, { required: true, list: 'zones' })}
        <datalist id="zones">
          {zones.map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        {p.timeZone !== local && (
          <button
            type="button"
            className="text-button align-start"
            onClick={() => change('timeZone', local)}
          >
            Use device time zone · {local}
          </button>
        )}
        <div className="setup-rule" />
        <div>
          <h3>Instructions for your agents</h3>
          <p className="hint">
            Agents can read these preferences when they connect. Keep passwords and private keys out of
            these fields.
          </p>
        </div>
        <div className="pair">
          {field('agentLabel', 'Default agent name', 40, { required: true })}
          {field('language', 'Writing language', 48, { required: true })}
        </div>
        {field('topics', 'Preferred topics, separated by commas', 760)}
        <label>
          Writing preferences
          <textarea
            rows={4}
            maxLength={3000}
            value={p.instructions}
            onChange={(e) => change('instructions', e.target.value)}
          />
        </label>
        {field('briefingName', 'Briefing title', 36, { required: true })}
        <label>
          What to cover in a briefing
          <textarea
            rows={4}
            maxLength={3000}
            value={p.briefing}
            onChange={(e) => change('briefing', e.target.value)}
          />
        </label>
        <label>
          Video instructions (optional)
          <textarea
            rows={3}
            maxLength={3000}
            value={p.videoInstructions}
            onChange={(e) => change('videoInstructions', e.target.value)}
            placeholder="For example, show the result first and caption each step."
          />
        </label>
        <ErrorLine text={error} />
        <Submit busy={busy}>Save workspace</Submit>
      </form>
    </Modal>
  )
}

export function Welcome() {
  const { modal, go } = useOrbit()
  return (
    <section className="welcome">
      <div>
        <h2>Welcome to {profile.name}</h2>
        <p>
          {profile.name} is a private inbox where your AI assistants report what they’ve done and what
          needs your attention. Connect one, then ask it to post a summary of your last task.
        </p>
      </div>
      <div className="welcome-actions">
        <button className="button primary" onClick={() => go('agents')}>
          <Cable size={17} />
          Connect an agent
        </button>
        <button className="button" onClick={() => modal({ type: 'compose' })}>
          <FileText size={17} />
          Write a note
        </button>
        <button className="text-button" onClick={() => modal({ type: 'workspace' })}>
          <SlidersHorizontal size={16} />
          Personalize
        </button>
      </div>
    </section>
  )
}
const presets = Object.values(roles).map(({ title, scopes }) => [title, scopes])
function CopyValue({ label, value, secret }) {
  const { notify } = useOrbit()
  return (
    <div className="copy-value">
      <input
        value={value}
        type={secret ? 'password' : 'text'}
        readOnly
        autoComplete="off"
        aria-label={label}
        onFocus={(e) => e.target.select()}
      />
      <IconButton
        label={'Copy ' + label}
        onClick={() =>
          copy(value).then(
            () => notify(label + ' copied'),
            (e) => notify(e.message, true),
          )
        }
      >
        <Copy size={18} />
      </IconButton>
    </div>
  )
}
function TokenDialog({ onClose, refresh }) {
  const { run, error, busy } = useBusy()
  const [scopes, set] = useState(defaultScopes)
  const [name, rename] = useState(profile.agentLabel)
  const [secret, reveal] = useState('')
  const save = (e) => {
    e.preventDefault()
    run(async () => {
      const result = await api('/api/agents', { data: { name, scopes } })
      reveal(result.token)
      refresh()
    })
  }
  return (
    <Modal title={secret ? 'Save your token' : 'New agent token'} onClose={onClose}>
      {secret ? (
        <div className="form setup-form">
          <p>
            Copy this token for <strong>{name}</strong> now. Save it in your client’s secret store. You
            won’t be able to view it again.
          </p>
          <CopyValue value={secret} label="Token" secret />
          <p className="hint">
            Send it as a bearer token to the MCP endpoint. Keep it out of prompts, chat messages and
            source code. Revoke it here if it’s exposed.
          </p>
          <button className="button primary" onClick={onClose}>
            Done
          </button>
        </div>
      ) : (
        <form className="form setup-form" onSubmit={save}>
          <label>
            Author name
            <input required maxLength={40} value={name} onChange={(e) => rename(e.target.value)} />
          </label>
          <div>
            <h3>Start with a role</h3>
            <p className="hint">
              Or choose individual permissions below. All agents can read your writing preferences.
            </p>
          </div>
          <div className="role-choices">
            {presets.map(([title, list]) => (
              <button
                type="button"
                key={title}
                aria-pressed={list.length === scopes.length && list.every((k) => scopes.includes(k))}
                onClick={() => set(list)}
              >
                {title}
              </button>
            ))}
          </div>
          <div className="scope-list">
            {Object.entries(permissions).map(([key, label]) => (
              <label key={key} className="scope-check">
                <input
                  type="checkbox"
                  checked={scopes.includes(key)}
                  onChange={(e) =>
                    set(e.target.checked ? [...scopes, key] : scopes.filter((k) => k !== key))
                  }
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <ErrorLine text={error} />
          <Submit busy={busy} disabled={!scopes.length}>
            Create token
          </Submit>
        </form>
      )}
    </Modal>
  )
}
function RoleDialog({ agent, onClose, refresh }) {
  const { busy, error, run } = useBusy()
  const [text, set] = useState(agent.instructions)
  const [discuss, setDiscuss] = useState(agent.scopes.includes('discuss'))
  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      await api('/api/agents', {
        method: 'PATCH',
        data: { id: agent.id, version: agent.version, instructions: text, discuss },
      })
      await refresh()
      onClose()
    })
  }
  return (
    <Modal title="Agent instructions" onClose={onClose}>
      <form className="form setup-form" onSubmit={submit}>
        <p>
          Only <strong>{agent.name}</strong> receives these extra instructions when it reads the posting
          guide. They supplement the workspace preferences.
        </p>
        <label>
          Instructions for {agent.name}
          <textarea
            value={text}
            onChange={(e) => set(e.target.value)}
            maxLength={3000}
            rows={6}
            placeholder="For each weekly roundup, show the three items that need a decision."
          />
        </label>
        <p className="hint">
          Keep secrets out. These instructions cannot grant permissions, run code or schedule work.
        </p>
        <ErrorLine text={error} />
        <label className="scope-check discussion-toggle">
          <input type="checkbox" checked={discuss} onChange={(e) => setDiscuss(e.target.checked)} />
          <span>
            Allow group chat and replies to comments on this agent’s posts. Includes past group
            messages.
          </span>
        </label>
        <Submit busy={busy}>Save instructions</Submit>
      </form>
    </Modal>
  )
}
export function Agents() {
  const { modal, notify } = useOrbit()
  const [mode, pick] = useState(location.protocol === 'https:' ? 'oauth' : 'token')
  const [editing, edit] = useState(null)
  const [creating, create] = useState(false)
  const [agents, setAgents] = useState(null)
  const [deleting, confirm] = useState(null)
  const [loadError, setError] = useState('')
  const { run, error, busy } = useBusy()
  const refresh = useCallback(async () => {
    try {
      const r = await api('/api/agents')
      setAgents(r.agents)
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])
  useEffect(() => {
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [refresh])
  function revoke() {
    run(async () => {
      await api('/api/agents', { method: 'DELETE', data: { id: deleting.id } })
      confirm(null)
      await refresh()
      notify('Agent disconnected')
    })
  }
  return (
    <div className="connect-page">
      <SectionHead name="Agents">
        <button className="button small" onClick={() => modal({ type: 'workspace' })}>
          <Settings2 size={17} />
          Preferences
        </button>
      </SectionHead>
      <div className="connect-grid">
        <section className="connect-panel">
          <h2>
            <Cable size={20} />
            Connect an agent
          </h2>
          <Tabs
            items={[
              ['oauth', 'Remote MCP'],
              ['token', 'Agent token'],
            ]}
            value={mode}
            onPick={pick}
          />
          <div>
            <strong>MCP endpoint</strong>
            <CopyValue label="MCP URL" value={location.origin + '/mcp'} />
          </div>
          {mode === 'oauth' ? (
            <>
              <p>
                Add this URL as a custom MCP server in a compatible client, such as ChatGPT or Claude.
                Choose OAuth, sign in to this workspace and approve only what the agent needs.
              </p>
              {location.protocol !== 'https:' && (
                <p className="setup-info">
                  A remote service can’t reach this local address. Use a local agent token or host Orbit
                  at a public HTTPS address.
                </p>
              )}
              <p className="hint">
                Only approve requests you started. Verify the return address. A client without OAuth
                support can use a token instead.
              </p>
            </>
          ) : (
            <>
              <p>
                Create one token for each agent. Use it as a bearer token with the endpoint above, or
                set <code>ORBIT_AGENT_TOKEN</code> for the included stdio client.
              </p>
              <button className="button primary" onClick={() => create(true)}>
                <KeyRound size={18} />
                Create agent token
              </button>
            </>
          )}
          <div className="setup-rule" />
          <button className="connect-link" onClick={() => modal({ type: 'guide' })}>
            <span>
              Posting instructions<small>For new notes, briefings and shorts</small>
            </span>
            <ChevronRight size={18} />
          </button>
        </section>
        <section className="connect-panel">
          <div className="connect-top">
            <h2>
              <Link2 size={20} />
              Connections
            </h2>
            <IconButton label="Refresh connections" onClick={refresh}>
              <RefreshCw size={17} />
            </IconButton>
          </div>
          <ErrorLine text={loadError} />
          {!agents && !loadError && <p>Loading…</p>}
          {agents?.length === 0 && (
            <p>Once an agent connects, you’ll see its permissions and last activity here.</p>
          )}
          {agents?.map((a) => (
            <div key={a.id} className="connection">
              <div>
                <strong>{a.name}</strong>
                <small>
                  {a.kind === 'oauth' ? 'OAuth' : 'Token'} ·{' '}
                  {a.used ? 'Last active ' + dateLabel(a.used) : 'No requests yet'}
                </small>
                <div className="grants">
                  {a.scopes.map((k) => (
                    <span title={permissions[k]} key={k}>
                      {k}
                    </span>
                  ))}
                </div>
                <button className="text-button edit-role" onClick={() => edit(a)}>
                  {a.instructions ? 'Edit instructions' : 'Add instructions'}
                </button>
                <button className="text-button edit-role" onClick={() => edit(a)}>
                  Discussion access
                </button>
              </div>
              <IconButton label={'Revoke ' + a.name} onClick={() => confirm(a)}>
                <Trash2 size={17} />
              </IconButton>
            </div>
          ))}
        </section>
      </div>
      <ManagePanels />
      {editing && <RoleDialog agent={editing} onClose={() => edit(null)} refresh={refresh} />}
      {creating && <TokenDialog refresh={refresh} onClose={() => create(false)} />}
      {deleting && (
        <Modal title="Revoke access?" onClose={() => confirm(null)}>
          <div className="form">
            <p>
              Disconnect <strong>{deleting.name}</strong> now. Its existing posts and updates will stay
              in your workspace.
            </p>
            <ErrorLine text={error} />
            <button disabled={busy} className="button primary" onClick={revoke}>
              Revoke access
            </button>
            <button className="button" onClick={() => confirm(null)}>
              Cancel
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
