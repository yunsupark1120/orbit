import React, { useMemo, useState } from 'react'
import {
  BriefcaseBusiness,
  CalendarDays,
  ArrowUpRight,
  ChevronRight,
  ChevronDown,
  Search,
  Plus,
  Copy,
  MessageCircle,
  Settings2,
  RefreshCw,
  MapPin,
  Pencil,
  FileText,
} from 'lucide-react'
import {
  useOrbit,
  classes,
  Modal,
  ErrorLine,
  Select,
  IconButton,
  Submit,
  Empty,
  copy,
  useBusy,
} from './shared.jsx'
import {
  primaryStages,
  stages,
  identity,
  adjustable,
  boardRows,
  stageCounts,
  getReports,
  parseReport,
  instructions,
} from '../common/jobs.js'
const stamp = (t) => new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const day = (d) =>
  new Date(d + 'T00:00:00').toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
const clip = (text, n = 110) => (text.length > n ? text.slice(0, n - 1) + '…' : text)
const tabs = [
  ['roles', 'Applications'],
  ['dates', 'Dates'],
  ['leads', 'Leads'],
  ['history', 'History'],
]
function useBoard() {
  const { posts, widgets } = useOrbit()
  const reports = useMemo(() => getReports(posts), [posts])
  const current = reports.find((r) => r.complete)
  const rows = boardRows(current, widgets.jobSteps.value)
  return { reports, current, rows }
}
function Metrics({ rows, active, onSelect }) {
  const counts = stageCounts(rows)
  const Tag = onSelect ? 'button' : 'div'
  return (
    <div className="job-metrics">
      {primaryStages.map((id) => (
        <Tag
          key={id}
          className={'job-stat job-' + id}
          {...(onSelect
            ? {
                type: 'button',
                'aria-pressed': active === id,
                onClick: () => onSelect(active === id ? 'all' : id),
              }
            : {})}
        >
          <strong>{counts[id]}</strong>
          <span>{stages[id]}</span>
        </Tag>
      ))}
    </div>
  )
}
export function JobModule() {
  const { current, rows, reports } = useBoard()
  const next = rows.find((j) => j.stage === 'action')
  return (
    <section className="dash-block jobs-preview">
      <div className="dash-section-head">
        <h2>
          <BriefcaseBusiness size={19} />
          Job tracker
        </h2>
        <a href="#jobs" className="text-button">
          Open tracker <ChevronRight size={16} />
        </a>
      </div>
      {rows.length ? (
        <a href="#jobs" className="job-preview-body">
          <Metrics rows={rows} />
          {next && (
            <p>
              <b>{next.company}</b> · {clip(next.next || next.role, 84)}
            </p>
          )}
          {current && <small>Report from {stamp(current.post.created)}</small>}
          {reports.length > 0 && reports[0] !== current && <small>Newer notes in History</small>}
        </a>
      ) : (
        <a className="date-empty" href="#jobs">
          {reports.length ? 'Review job updates' : 'Track your applications'}
        </a>
      )}
    </section>
  )
}
export function JobShortcut() {
  const { widgets } = useOrbit()
  const { reports, rows } = useBoard()
  if (
    !reports.length &&
    !rows.length &&
    !['dashboard', 'feed'].some((tab) => widgets.layout.value[tab].includes('jobs'))
  )
    return null
  const count = rows.filter((row) => row.stage === 'action').length
  return (
    <a className="job-shortcut" href="#jobs">
      <BriefcaseBusiness size={20} />
      <b>Job tracker</b>
      <span>
        {count ? count + ' need' + (count === 1 ? 's' : '') + ' your input' : 'View applications'}
      </span>
      <ChevronRight size={17} />
    </a>
  )
}
export function JobPost({ post }) {
  const { openPost } = useOrbit()
  const report = parseReport(post)
  return (
    <div className="job-post-card">
      <button type="button" onClick={() => openPost(post)}>
        <span className="job-post-label">
          <BriefcaseBusiness size={18} />
          Job tracker <ChevronRight size={17} />
        </span>
        <strong className="job-post-title">{post.title}</strong>
        {report.complete && <Metrics rows={report.jobs} />}
        <p>{clip(report.changes || post.summary || post.body || '', 160)}</p>
        <span className="text-button">
          {report.complete ? 'View applications' : 'View update'} <ArrowUpRight size={16} />
        </span>
      </button>
      <button className="text-button job-original" onClick={() => openPost(post, true)}>
        Original post
      </button>
    </div>
  )
}
function Setup({ standalone = false }) {
  const { notify } = useOrbit()
  const { busy, error, run } = useBusy()
  return (
    <details className="job-setup" open={standalone || undefined}>
      <summary>
        <Settings2 size={17} /> Agent instructions
      </summary>
      <p>
        Use your existing publishing connection. Orbit reads each report and keeps the previous ones in
        History.
      </p>
      <pre>{instructions}</pre>
      <ErrorLine text={error} />
      <button
        disabled={busy}
        className="button small"
        onClick={() =>
          run(async () => {
            await copy(instructions)
            notify('Job instructions copied')
          })
        }
      >
        <Copy size={16} /> Copy instructions
      </button>
    </details>
  )
}
function JobEditor({ item, all, close, done }) {
  const { widgets, saveWidget, notify } = useOrbit()
  const [base] = useState(widgets.jobSteps)
  const [value, set] = useState(() => ({
    company: item?.company || '',
    role: item?.role || '',
    location: item?.location || '',
    stage: item?.stage || 'action',
    next: item?.next || '',
    due: item?.due || '',
    url: item?.url || '',
    manual: item ? !!item.manual : true,
  }))
  const { run, busy, error } = useBusy()
  const field = (key) => ({
    value: value[key],
    onChange: (e) => set({ ...value, [key]: e.target.value }),
  })
  const [confirm, ask] = useState(false)
  const save = (remove = false) =>
    run(async () => {
      const key = identity(value)
      if (!remove && all.some((row) => row.key === key && row.key !== item?.key))
        throw Error('That role is already on the board. Open it to make a change.')
      const items = base.value.filter((v) => identity(v) !== (item?.key || key))
      if (!remove) {
        if (value.manual) items.push(value)
        else {
          const original = item.original || item
          const fields = adjustable.filter((key) => value[key].trim() !== (original[key] || '').trim())
          if (fields.length) items.push({ ...value, fields })
        }
      }
      await saveWidget('jobSteps', items, base.version)
      done(remove ? item?.original?.stage : value.stage)
      notify(
        remove
          ? item?.manual
            ? 'Application removed'
            : 'Restored report details'
          : 'Job tracker updated',
      )
    })
  return (
    <Modal title={item ? 'Edit application' : 'Add application'} onClose={close}>
      <form
        className="form job-editor"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {value.manual ? (
          <>
            <label>
              Company
              <input required {...field('company')} maxLength={100} data-autofocus />
            </label>
            <label>
              Role
              <input required {...field('role')} maxLength={200} />
            </label>
            <label>
              Location
              <input {...field('location')} maxLength={100} placeholder="City or remote" />
            </label>
          </>
        ) : (
          <div className="job-edit-title">
            <b>{item.company}</b>
            <p>
              {item.role} · {item.location}
            </p>
          </div>
        )}
        <label>
          Stage
          <Select aria-label="Stage" {...field('stage')}>
            {Object.entries(stages).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </Select>
        </label>
        <label>
          Next step
          <textarea
            aria-label="Next step"
            rows={3}
            maxLength={900}
            placeholder="What needs to happen next?"
            {...field('next')}
          />
        </label>
        <label>
          Follow-up date
          <input type="date" {...field('due')} />
        </label>
        <label>
          Job listing
          <input type="url" maxLength={1200} placeholder="https://…" {...field('url')} />
        </label>
        <p className="hint">
          {value.manual
            ? 'This entry stays in your tracker.'
            : 'Only the fields you change stay on this board. Other details follow new reports. The original post stays unchanged.'}
        </p>
        <ErrorLine text={error} />
        {base.version !== widgets.jobSteps.version && (
          <p role="alert">The board changed elsewhere. Reopen the application before saving.</p>
        )}
        <div className="form-foot">
          {item?.changed && (
            <button
              type="button"
              className="text-button"
              disabled={busy}
              onClick={() => (confirm ? save(true) : ask(true))}
            >
              {confirm ? 'Confirm' : item.manual ? 'Remove' : 'Restore report'}
            </button>
          )}
          <button type="button" className="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <Submit
            busy={busy}
            disabled={
              !value.company.trim() || !value.role.trim() || base.version !== widgets.jobSteps.version
            }
          >
            Save
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
function Role({ job, post, edit, today }) {
  const { discussionDrafts, go } = useOrbit()
  const ask = () => {
    if (!discussionDrafts.current.get(post.id)?.text) {
      discussionDrafts.current.set(post.id, {
        text: job.company + ' · ' + job.role + (job.location ? ' (' + job.location + ')' : '') + ' — ',
      })
    }
    go('comments/' + post.id)
  }
  return (
    <article className={'job-row job-' + job.stage}>
      <details>
        <summary>
          <span className="job-row-header">
            <b>{job.company}</b>
            <span className="job-chip">{stages[job.stage]}</span>
            <ChevronDown className="job-bend" size={17} />
          </span>
          <span className="job-role">{job.role}</span>
          {job.location && (
            <span className="job-place">
              <MapPin size={14} />
              {job.location}
            </span>
          )}
          {(job.next || job.details) && (
            <span className="job-next">
              {job.next && <b>Next </b>}
              {clip(job.next || job.details, 138)}
            </span>
          )}
          {job.due && (
            <span className={classes('job-due', job.due <= today && 'due-now')}>
              <CalendarDays size={15} />
              {job.due < today ? 'Overdue · ' : job.due === today ? 'Today · ' : ''}
              {day(job.due)}
            </span>
          )}
          {job.changed && (
            <span className="job-adjusted">
              {job.original
                ? job.original.stage !== job.stage
                  ? 'Your update · Report says ' + stages[job.original.stage]
                  : 'Your update'
                : 'Added by you'}
            </span>
          )}
        </summary>
        <div className="job-more">
          {job.next?.length > 138 && <p>{job.next}</p>}
          {job.details && (job.next || job.details.length > 138) && <p>{job.details}</p>}
          {job.original && job.original.next !== job.next && job.original.next && (
            <p>
              <b>Reported next step</b> · {job.original.next}
            </p>
          )}
          <div className="job-row-actions">
            {edit && (
              <button className="button small" onClick={() => edit(job)}>
                <Pencil size={15} /> Edit
              </button>
            )}
            {post && (!job.manual || job.original) && post.author !== 'You' && (
              <button className="text-button" onClick={ask}>
                <MessageCircle size={16} /> Ask author
              </button>
            )}
            {job.url && (
              <a href={job.url} className="text-button" target="_blank" rel="noreferrer">
                Listing
                <ArrowUpRight size={16} />
              </a>
            )}
          </div>
        </div>
      </details>
    </article>
  )
}
function ReportHistory({ reports, current, showBoard }) {
  const { go, openPost, widgets, saveWidget, notify } = useOrbit()
  const { busy, run, error } = useBusy()
  const saved = widgets.jobSteps
  const old = saved.value.filter((v) => !v.manual && !current?.jobs.some((j) => j.key === identity(v)))
  const bringBack = (selected) =>
    run(async () => {
      const items = saved.value.map((v) => (v === selected ? { ...v, manual: true } : v))
      await saveWidget('jobSteps', items, saved.version)
      notify('Application added to your board')
      showBoard(selected.stage)
      go('jobs')
    })
  return (
    <div className="job-history">
      {old.length > 0 && (
        <details className="job-changes">
          <summary>Personal updates outside the latest report ({old.length})</summary>
          <ErrorLine text={error} />
          {old.map((item) => (
            <article key={identity(item)}>
              <h3>
                {item.company} · {item.role}
              </h3>
              <p>
                {item.location} · {stages[item.stage]}
                {item.due ? ' · ' + day(item.due) : ''}
              </p>
              {item.next && <p>{item.next}</p>}
              <button className="text-button" disabled={busy} onClick={() => bringBack(item)}>
                Keep on my board
              </button>
            </article>
          ))}
        </details>
      )}
      <h2>
        Tracker updates <span>{reports.length}</span>
      </h2>
      {reports.map((report) => {
        const { post } = report
        return (
          <article key={post.id}>
            <div className="job-time">
              <time dateTime={new Date(post.created).toISOString()}>{stamp(post.created)}</time> ·{' '}
              {post.author}
            </div>
            <h3>{post.title}</h3>
            <p>{clip(report.changes || post.summary || post.body || '', 180)}</p>
            <div className="job-row-actions">
              {report.complete && (
                <button
                  className="text-button"
                  onClick={() => {
                    showBoard()
                    go(report === current ? 'jobs' : 'jobs/' + post.id)
                  }}
                >
                  {report === current ? 'Latest board' : 'View snapshot'}
                  <ChevronRight size={16} />
                </button>
              )}
              <button className="text-button" onClick={() => openPost(post, true)}>
                <FileText size={16} />
                Original post
              </button>
            </div>
          </article>
        )
      })}
      {!reports.length && <p>Agent reports will appear here. Manual applications are on your board.</p>}
    </div>
  )
}
function SourceDetails({ report }) {
  const extras = report?.groups.filter((g) => g.key !== 'changes') || []
  return (
    <div className="job-groups">
      <h2>Leads and outcomes</h2>
      <p>Reported separately from active applications.</p>
      {extras.map((group, i) => (
        <details key={i} open={i === 0}>
          <summary>
            <span>{group.name}</span>
            {group.count != null && <b>{group.count}</b>}
            <ChevronDown size={17} />
          </summary>
          <ul>
            {group.lines.map((text, j) => (
              <li key={j}>{text}</li>
            ))}
          </ul>
        </details>
      ))}
      {!extras.length && <p>No additional leads in this report.</p>}
    </div>
  )
}
function Dates({ rows, report, select, today }) {
  const dates = rows
    .filter((j) => j.due && j.stage !== 'closed')
    .sort((a, b) => a.due.localeCompare(b.due))
  return (
    <div className="job-dates">
      <h2>Dates to remember</h2>
      {!!dates.length && (
        <section>
          <h3>Follow-up dates</h3>
          {dates.map((j) => (
            <button key={j.key} className="job-event" onClick={() => select(j)}>
              <span className={classes('job-due', j.due <= today && 'due-now')}>
                {j.due < today ? 'Overdue · ' : j.due === today ? 'Today · ' : ''}
                {day(j.due)}
              </span>
              <b>{j.company}</b>
              <span>{j.role}</span>
              <ChevronRight size={16} />
            </button>
          ))}
        </section>
      )}
      {report?.calendar.map((c, i) => (
        <section key={i}>
          <h3>
            <CalendarDays size={18} />
            {c.title}
          </h3>
          {c.text
            .split(c.key === 'follow' ? /\n|(?<=\.)\s+(?=[A-Z][a-z]+ \d{1,2}[: ,])/g : /\n/)
            .map((s, n) => (
              <p key={n}>{s}</p>
            ))}
        </section>
      ))}
      <p className="job-hint">
        Add a follow-up date by opening an application and choosing Edit. Estimates in reports stay as
        written.
      </p>
    </div>
  )
}
export function Jobs() {
  const { go, param, now, load, cursor, olderError, openPost } = useOrbit()
  const { reports, current, rows: live } = useBoard()
  const selected = param ? reports.find((r) => r.post.id === param) : null
  const report = selected || current
  const historical = selected && selected !== current
  const rows = historical ? selected.jobs : live
  const post = report?.post
  const today = now.slice(0, 10)
  const { mark, widgets } = useOrbit()
  React.useEffect(() => {
    if (param && post && post.id === param && !post.viewed) mark(post.id, { viewed: true })
  }, [param, post?.id, post?.viewed, mark])
  const [tab, pick] = useState('roles'),
    [target, filter] = useState(null),
    [query, search] = useState('')
  const [editor, edit] = useState(null)
  const [checking, busy] = useState(false)
  const order = Object.keys(stages)
  const active = target || (rows.some((j) => j.stage === 'action') ? 'action' : 'all')
  const all = active === 'all'
  const q = query.trim().toLowerCase()
  const filtered = rows.filter((j) =>
    q
      ? [j.company, j.role, j.location, j.next, j.details].join(' ').toLowerCase().includes(q)
      : all || j.stage === active,
  )
  filtered.sort(
    (a, b) =>
      (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31') ||
      order.indexOf(a.stage) - order.indexOf(b.stage),
  )
  const totals = stageCounts(rows)
  const choose = (id) => {
    filter(id)
    search('')
    pick('roles')
  }
  const finished = (stage) => {
    edit(null)
    choose(stage || 'all')
  }
  const refresh = async () => {
    busy(true)
    try {
      await load(true)
    } finally {
      busy(false)
    }
  }
  const other = rows.filter((j) => !primaryStages.includes(j.stage))
  const hasContent = !!(rows.length || reports.length || widgets.jobSteps.value.length)
  const source = () => openPost(post, true)
  if (param && !selected)
    return (
      <Empty
        icon={BriefcaseBusiness}
        title={cursor ? 'Loading report…' : 'Report unavailable'}
        action={
          <button className="button" onClick={() => go('jobs')}>
            Current board
          </button>
        }
      >
        Archived and private library items stay outside the tracker.
      </Empty>
    )
  return (
    <section className="jobs" aria-label="Job tracker">
      <header className="jobs-head">
        <h1>Job tracker</h1>
        <IconButton label="Refresh tracker" disabled={checking} onClick={refresh}>
          <RefreshCw size={18} className={checking ? 'spinning' : ''} />
        </IconButton>
        {!historical && (
          <button className="button primary small" onClick={() => edit({})}>
            <Plus size={17} />
            Add job
          </button>
        )}
      </header>
      {olderError && (
        <p className="job-warning">Some earlier updates could not load. Refresh to try again.</p>
      )}
      {historical && (
        <div className="job-warning">
          {report.complete ? 'Past snapshot' : 'Partial update'}
          <button className="text-button" onClick={() => go('jobs')}>
            Latest board <ChevronRight size={16} />
          </button>
        </div>
      )}
      {post && (
        <div className="job-source">
          <span>
            {post.author} ·{' '}
            <time dateTime={new Date(post.created).toISOString()}>{stamp(post.created)}</time>
          </span>
          <button className="text-button" onClick={source}>
            Original post <ArrowUpRight size={15} />
          </button>
        </div>
      )}
      {!historical && reports.length > 0 && reports[0] !== current && tab !== 'history' && (
        <button className="job-warning" onClick={() => pick('history')}>
          {current ? 'A newer note is available.' : 'Updates are available. No full report yet.'}
          <span>History ›</span>
        </button>
      )}
      {hasContent ? (
        <>
          <nav className="jobs-tabs" aria-label="Job tracker sections">
            {tabs.map(([id, title]) => (
              <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => pick(id)}>
                {title}
              </button>
            ))}
          </nav>
          {tab === 'roles' ? (
            <>
              {!historical && <Metrics rows={rows} active={q ? 'all' : active} onSelect={choose} />}
              {historical && report.complete && (
                <Metrics rows={rows} active={q ? 'all' : active} onSelect={choose} />
              )}
              {historical && !report.complete && (
                <div className="job-partial">
                  <h2>{post.title}</h2>
                  <p>{post.summary || post.body}</p>
                  <button className="button small" onClick={source}>
                    Read update
                  </button>
                </div>
              )}
              {(!historical || report.complete) && (
                <>
                  <div className="jobs-search">
                    <Search size={18} />
                    <input
                      type="search"
                      aria-label="Search all applications"
                      value={query}
                      onChange={(e) => search(e.target.value)}
                      placeholder="Search applications"
                    />
                  </div>
                  {!!other.length && (
                    <div className="job-other">
                      {['offer', 'closed'].map((k) =>
                        totals[k] > 0 ? (
                          <button
                            key={k}
                            className="text-button"
                            aria-pressed={active === k && !q}
                            onClick={() => choose(k)}
                          >
                            {stages[k]} · {totals[k]}
                          </button>
                        ) : null,
                      )}
                    </div>
                  )}
                  <div className="job-list-head">
                    <h2>
                      {q
                        ? 'Search results'
                        : all
                          ? 'All applications'
                          : active === 'action'
                            ? 'Needs your input'
                            : active === 'interview'
                              ? 'Tests and interviews'
                              : active === 'applied'
                                ? 'Waiting for a reply'
                                : stages[active]}{' '}
                      <span>{filtered.length}</span>
                    </h2>
                    {(q || !all) && (
                      <button className="text-button" onClick={() => choose('all')}>
                        Show all
                      </button>
                    )}
                  </div>
                  {filtered.map((job) => (
                    <Role key={job.key} {...{ job, post, today }} edit={historical ? null : edit} />
                  ))}
                  {!filtered.length && (
                    <p className="job-hint">
                      {q
                        ? 'No matches. Try a different company or role.'
                        : 'No applications in this stage.'}
                    </p>
                  )}
                  {report?.changes && (
                    <details className="job-changes">
                      <summary>What changed in this report</summary>
                      <p>{report.changes}</p>
                    </details>
                  )}
                </>
              )}
            </>
          ) : tab === 'dates' ? (
            <Dates
              rows={rows}
              report={report}
              today={today}
              select={(j) => {
                choose(j.stage)
                search(j.company)
              }}
            />
          ) : tab === 'leads' ? (
            <SourceDetails report={report} />
          ) : (
            <ReportHistory
              reports={reports}
              current={current}
              showBoard={(stage) => choose(stage || null)}
            />
          )}
        </>
      ) : (
        <Empty icon={BriefcaseBusiness} title="Track your first application">
          Add one role now or ask an agent to post your current list. Each full report updates this
          board.
        </Empty>
      )}
      {!historical && <Setup standalone={!hasContent} />}
      {editor && (
        <JobEditor
          item={editor.company ? editor : null}
          all={live}
          close={() => edit(null)}
          done={finished}
        />
      )}
    </section>
  )
}
