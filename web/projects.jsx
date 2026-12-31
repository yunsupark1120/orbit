import {
  CalendarDays as DeadlineIcon,
  CornerDownRight as NextIcon,
  Search as FindProject,
} from 'lucide-react'
import { distance } from '../common/context.js'
import { JobShortcut } from './jobs.jsx'
import { ProjectCard, ProjectTools, ProjectWork, ProjectSources } from './work.jsx'
import { sortWork } from '../common/work.js'
import React, { useState } from 'react'
import { DateGroup } from './dates.jsx'
import {
  Plus,
  Check,
  Pencil,
  Archive,
  ArchiveRestore,
  ChevronRight,
  FolderOpen,
  Unlink,
  Trash2,
  X,
} from 'lucide-react'
import {
  useOrbit,
  Modal,
  IconButton,
  MiniPost,
  projectIcons,
  palettes,
  ProjectIcon,
  ProjectBar,
  progress,
  tasksDone,
  Empty,
  SectionHead,
  Submit,
  ErrorLine,
  useBusy,
  Tabs,
  classes,
  allText,
} from './shared.jsx'
function NextAction({ row }) {
  const { task, date, days } = row
  if (row.p.archived || (!task && !date)) return null
  return (
    <div className="project-next">
      {task && (
        <span>
          <NextIcon size={15} />
          <span>
            <b>Next</b> {task.title}
          </span>
        </span>
      )}
      {date && (
        <span className={days < 0 ? 'past-date' : days === 0 ? 'today-date' : ''}>
          <DeadlineIcon size={15} />
          <span>
            <time dateTime={date.day}>
              {days < 0
                ? -days + 'd overdue'
                : days === 0
                  ? 'Today'
                  : days === 1
                    ? 'Tomorrow'
                    : days < 7
                      ? 'In ' + days + ' days'
                      : date.day}
            </time>{' '}
            · {date.title}
          </span>
        </span>
      )}
    </div>
  )
}
export function Projects() {
  const { projects, modal, work, dates, now, param } = useOrbit()
  const today = now.slice(0, 10)
  const [mode, setMode] = useState(param === 'tasks' ? 'tasks' : 'current')
  const [query, search] = useState(''),
    [finding, showSearch] = useState(false)
  const deadlines = new Map()
  for (const d of dates || []) {
    if (!d.projectId || d.done) continue
    if (!deadlines.has(d.projectId) || d.day < deadlines.get(d.projectId).day)
      deadlines.set(d.projectId, d)
  }
  const rows = sortWork(
    projects.filter((p) => p.archived === (mode === 'archived')),
    work,
  ).map((row) => {
    const { p } = row,
      task = p.tasks.find((t) => !t.done),
      date = deadlines.get(p.id)
    return { ...row, task, date, days: date ? distance(date.day, today) : Infinity }
  })
  const words = query.trim().toLocaleLowerCase().split(/\s+/)
  const list = rows.filter((row) => {
    if (mode === 'tasks' && !row.task) return false
    if (mode === 'needs' && !row.needs) return false
    if (mode === 'due' && row.days > 7) return false
    if (mode === 'done' && (!row.p.tasks.length || row.task)) return false
    if (!query.trim()) return true
    const searchText = [
      row.p.title,
      row.p.description,
      row.title,
      row.date?.title,
      row.track?.repo,
      ...row.p.tasks.map((t) => t.title),
    ]
      .join(' ')
      .toLocaleLowerCase()
    return words.every((word) => searchText.includes(word))
  })
  if (mode === 'due') list.sort((a, b) => a.days - b.days)
  const show = (key, label, test) =>
    mode === key || (mode !== 'archived' && rows.some(test)) ? [[key, label]] : []
  const filters = [
    ['current', 'Active'],
    ...show('needs', 'Needs you', (r) => r.needs),
    ['tasks', 'Open tasks'],
    ...show('due', 'Due soon', (r) => r.days <= 7),
    ...show('done', 'Tasks done', (r) => r.p.tasks.length && !r.task),
    ['archived', 'Archived'],
  ]
  const clear = () => {
    search('')
    setMode('current')
    showSearch(false)
  }
  return (
    <>
      <SectionHead name="Projects">
        <button className="button primary small" onClick={() => modal({ type: 'project' })}>
          <Plus size={17} />
          New project
        </button>
      </SectionHead>
      <JobShortcut />
      <div className="project-filters">
        <Tabs
          className="orbit-pills"
          label="Filter projects"
          items={filters}
          value={mode}
          onPick={setMode}
        />
        <IconButton
          label={finding ? 'Close project search' : 'Search projects'}
          aria-expanded={finding}
          onClick={() => {
            search('')
            showSearch(!finding)
          }}
        >
          {finding ? <X size={20} /> : <FindProject size={20} />}
        </IconButton>
      </div>
      {finding && (
        <div className="project-search">
          <input
            autoFocus
            aria-label="Find a project or task"
            type="search"
            placeholder="Search projects and tasks"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                search('')
                showSearch(false)
              }
            }}
          />
        </div>
      )}
      {mode === 'current' && !finding && <ProjectTools />}
      {mode === 'due' && <p className="hint">Overdue or due in the next 7 days</p>}
      {list.length ? (
        <div className="project-list">
          {list.map((row) => {
            const p = row.p
            return row.track || (row.handoff && !row.handoff.resolved) ? (
              <ProjectCard row={row} key={p.id}>
                <NextAction row={row} />
              </ProjectCard>
            ) : (
              <a className="project-card" key={p.id} href={'#project/' + p.id}>
                <div className="project-card-head">
                  <ProjectIcon project={p} />
                  <h2>{p.title}</h2>
                  <ChevronRight size={20} />
                </div>
                {p.description && <p>{p.description}</p>}
                <NextAction row={row} />
                <div className="project-count">
                  <span>
                    {p.tasks.length
                      ? tasksDone(p) + ' of ' + p.tasks.length + ' tasks'
                      : 'No tasks yet'}
                  </span>
                  {!!p.links.length && (
                    <span>
                      {p.links.length} linked {p.links.length === 1 ? 'post' : 'posts'}
                    </span>
                  )}
                </div>
                <ProjectBar project={p} />
              </a>
            )
          })}
        </div>
      ) : query.trim() || !['current', 'archived'].includes(mode) ? (
        <Empty
          icon={FolderOpen}
          title={
            query.trim()
              ? 'No matching projects'
              : mode === 'tasks'
                ? 'No open tasks'
                : 'No projects in this view'
          }
          action={
            <button className="button small" onClick={clear}>
              Show active projects
            </button>
          }
        />
      ) : (
        <Empty
          icon={FolderOpen}
          title={mode === 'archived' ? 'No archived projects' : 'Make your first project'}
        >
          {mode === 'archived'
            ? 'You can restore a project here at any time.'
            : 'Add a few tasks and link the notes that will help you finish.'}
        </Empty>
      )}
    </>
  )
}
export function ProjectPage({ id }) {
  const { projects, posts, modal, saveProject, notify } = useOrbit()
  const p = projects.find((el) => el.id === id)
  const [task, setTask] = useState(''),
    [edit, setEdit] = useState(null)
  const { run, busy, error } = useBusy()
  if (!p)
    return (
      <Empty
        title="Project unavailable"
        action={
          <a className="button" href="#projects">
            See projects
          </a>
        }
      />
    )
  const files = p.links.map((id) => posts.find((n) => n.id === id)).filter(Boolean)
  const change = (fields) => saveProject({ ...p, ...fields })
  const toggle = (t) =>
    run(() => change({ tasks: p.tasks.map((el) => (el.id === t.id ? { ...t, done: !t.done } : el)) }))
  const add = (e) => {
    e.preventDefault()
    const title = task.trim()
    if (title)
      run(async () => {
        await change({ tasks: [...p.tasks, { title, done: false }] })
        setTask('')
      })
  }
  const patch = (e) => {
    e.preventDefault()
    if (!edit.title.trim()) return
    run(async () => {
      await change({ tasks: p.tasks.map((el) => (el.id === edit.id ? edit : el)) })
      setEdit(null)
    })
  }
  return (
    <div className="project-page">
      <div className="crumb">
        <a href="#projects">Projects</a>
        <ChevronRight size={15} />
        <span>{p.title}</span>
      </div>
      <section className="project-summary">
        <div className="project-card-head">
          <ProjectIcon project={p} />
          <h1>{p.title}</h1>
          <IconButton label="Edit project" onClick={() => modal({ type: 'project', project: p })}>
            <Pencil size={19} />
          </IconButton>
        </div>
        {p.description && <p>{p.description}</p>}
        {!!p.tasks.length && (
          <>
            <div className="project-count">
              <span>
                {tasksDone(p)} of {p.tasks.length} complete
              </span>
              <strong>{progress(p)}%</strong>
            </div>
            <ProjectBar project={p} />
          </>
        )}
      </section>
      <ProjectWork p={p} />
      <ErrorLine text={error} />
      {p.archived ? (
        <button className="button restore" onClick={() => run(() => change({ archived: false }))}>
          <ArchiveRestore size={17} />
          Restore project
        </button>
      ) : null}
      <section className="tasks">
        <div className="side-title">
          <h2>Tasks</h2>
        </div>
        {p.tasks.map((t) =>
          edit?.id === t.id && !edit.remove ? (
            <form key={t.id} onSubmit={patch} className="task-form">
              <input
                aria-label="Edit task"
                autoFocus
                required
                maxLength={240}
                value={edit.title}
                onChange={(e) => setEdit({ ...edit, title: e.target.value })}
              />
              <Submit busy={busy} disabled={!edit.title.trim()}>
                Save
              </Submit>
              <IconButton label="Cancel edit" onClick={() => setEdit(null)}>
                <X size={19} />
              </IconButton>
            </form>
          ) : (
            <div key={t.id} className={classes('task-item', t.done && 'done')}>
              <label>
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={() => toggle(t)}
                  disabled={busy || p.archived}
                />
                <span>{t.title}</span>
              </label>
              {!p.archived && (
                <>
                  <IconButton
                    className="task-action"
                    label={'Edit ' + t.title}
                    onClick={() => setEdit(t)}
                  >
                    <Pencil size={16} />
                  </IconButton>
                  <IconButton
                    className="task-action"
                    label={'Remove ' + t.title}
                    onClick={() => setEdit({ id: t.id, title: t.title, remove: true })}
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </>
              )}
            </div>
          ),
        )}
        {edit?.remove && (
          <div className="confirm-row">
            Remove this task?
            <button
              className="button small danger"
              onClick={() =>
                run(async () => {
                  await change({ tasks: p.tasks.filter((t) => t.id !== edit.id) })
                  setEdit(null)
                })
              }
            >
              Remove
            </button>
            <button className="button small" onClick={() => setEdit(null)}>
              Cancel
            </button>
          </div>
        )}
        {!p.archived && (
          <form className="task-form" onSubmit={add}>
            <input
              value={task}
              id="new-project-task"
              aria-label="New task"
              maxLength={240}
              onChange={(e) => setTask(e.target.value)}
              placeholder="Add a task…"
            />
            <Submit disabled={!task.trim()} busy={busy}>
              Add
            </Submit>
          </form>
        )}
      </section>
      <DateGroup project={p} />
      <ProjectSources p={p} />
      <section className="attached">
        <div className="side-title">
          <h2>Linked posts</h2>
          {!p.archived && (
            <button className="text-button" onClick={() => modal({ type: 'attach', project: p })}>
              <Plus size={17} />
              Link posts
            </button>
          )}
        </div>
        {files.length ? (
          files.map((n) => (
            <MiniPost key={n.id} post={n}>
              {!p.archived && (
                <IconButton
                  label={'Unlink ' + n.title}
                  onClick={() =>
                    run(async () => {
                      await change({ links: p.links.filter((key) => key !== n.id) })
                      notify('Post unlinked')
                    })
                  }
                >
                  <Unlink size={17} />
                </IconButton>
              )}
            </MiniPost>
          ))
        ) : (
          <p className="hint">Keep the relevant notes, briefs and shorts with this project.</p>
        )}
      </section>
    </div>
  )
}
export function ProjectDialog({ onClose, project: p, linkId }) {
  const { saveProject, notify, go, projects } = useOrbit()
  const { run, busy, error } = useBusy()
  const [form, set] = useState(
    p || {
      title: '',
      description: '',
      icon: 'target',
      color: palettes[projects.length % palettes.length],
      tasks: [],
      links: linkId ? [linkId] : [],
    },
  )
  const change = (delta) => set((s) => ({ ...s, ...delta }))
  const save = (e) => {
    e.preventDefault()
    run(async () => {
      const pj = await saveProject(form)
      onClose()
      notify(linkId ? 'Project created with linked post' : p ? 'Project updated' : 'Project created')
      if (!p && !linkId) go('project/' + pj.id)
    })
  }
  return (
    <Modal title={p ? 'Edit project' : 'New project'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <label>
          Project name
          <input
            data-autofocus
            value={form.title}
            required
            maxLength={74}
            placeholder="What are you working on?"
            onChange={(e) => change({ title: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            value={form.description}
            rows={3}
            maxLength={1200}
            placeholder="What would success look like?"
            onChange={(e) => change({ description: e.target.value })}
          />
        </label>
        <fieldset>
          <legend>Icon</legend>
          <div className="style-list">
            {Object.keys(projectIcons).map((k) => (
              <button
                type="button"
                className={form.icon === k ? 'chosen' : ''}
                aria-label={k}
                aria-pressed={form.icon === k}
                onClick={() => change({ icon: k })}
                key={k}
              >
                <ProjectIcon project={{ icon: k, color: form.color }} />
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend>Color</legend>
          <div className="colors">
            {palettes.map((k) => (
              <button
                type="button"
                aria-pressed={form.color === k}
                className={k}
                key={k}
                aria-label={k}
                onClick={() => change({ color: k })}
              >
                {form.color === k && <Check size={17} />}
              </button>
            ))}
          </div>
        </fieldset>
        <ErrorLine text={error} />
        <div className="form-foot">
          {p && (
            <button
              type="button"
              className="text-button neutral"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await saveProject({ ...p, archived: !p.archived })
                  notify(p.archived ? 'Project restored' : 'Project archived')
                  onClose()
                  go('projects')
                })
              }
            >
              {p.archived ? <ArchiveRestore size={17} /> : <Archive size={17} />}
              {p.archived ? 'Restore' : 'Archive'}
            </button>
          )}
          <Submit busy={busy} disabled={!form.title.trim()}>
            {p ? 'Save changes' : 'Create project'}
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
export function LinkDialog({ post: p, onClose }) {
  const { projects, saveProject, modal, notify } = useOrbit()
  const { run, busy, error } = useBusy()
  const list = projects.filter((proj) => !proj.archived)
  return (
    <Modal title="Add to project" onClose={onClose}>
      <div className="form">
        <p className="hint">{p.title}</p>
        <div>
          {list.map((proj) => {
            const checked = proj.links.includes(p.id)
            return (
              <button
                key={proj.id}
                className="choice-row"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await saveProject({
                      ...proj,
                      links: checked ? proj.links.filter((id) => id !== p.id) : [p.id, ...proj.links],
                    })
                    onClose()
                    notify(checked ? 'Unlinked from ' + proj.title : 'Added to ' + proj.title)
                  })
                }
              >
                <ProjectIcon project={proj} />
                <strong>{proj.title}</strong>
                <span className={classes('choice-mark', checked && 'on')}>
                  {checked ? <Check size={17} /> : <Plus size={16} />}
                </span>
              </button>
            )
          })}
        </div>
        <ErrorLine text={error} />
        <button className="button" onClick={() => modal({ type: 'project', linkId: p.id })}>
          <Plus size={18} />
          Create project
        </button>
      </div>
    </Modal>
  )
}
export function AttachDialog({ project, onClose }) {
  const { posts, saveProject, notify } = useOrbit()
  const { run, busy, error } = useBusy()
  const [selected, set] = useState(project.links)
  const [query, search] = useState('')
  const list = posts.filter((p) => !p.archived && allText(p).includes(query.toLowerCase().trim()))
  const toggle = (p) => set((a) => (a.includes(p.id) ? a.filter((id) => id !== p.id) : [p.id, ...a]))
  return (
    <Modal title="Link posts" onClose={onClose}>
      <div className="form">
        <input
          type="search"
          data-autofocus
          aria-label="Find posts"
          placeholder="Find a post…"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <div className="attach-results">
          {list.length ? (
            list.map((p) => (
              <MiniPost key={p.id} post={p} onPick={toggle}>
                <input
                  type="checkbox"
                  aria-label={'Link ' + p.title}
                  checked={selected.includes(p.id)}
                  onChange={() => toggle(p)}
                />
              </MiniPost>
            ))
          ) : (
            <p className="hint">No matching posts.</p>
          )}
        </div>
        <ErrorLine text={error} />
        <div className="form-foot">
          <button
            className="button primary"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await saveProject({ ...project, links: selected })
                notify('Linked posts updated')
                onClose()
              })
            }
          >
            Save links
          </button>
        </div>
      </div>
    </Modal>
  )
}
