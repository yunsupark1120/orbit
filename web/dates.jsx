import { profile } from '../common/profile.js'
import React, { useState, useRef } from 'react'
import { Plus, CalendarDays, Check, CalendarPlus, Pencil, Trash2, ExternalLink } from 'lucide-react'
import {
  useOrbit,
  IconButton,
  Modal,
  ErrorLine,
  useBusy,
  Submit,
  Select,
  SectionHead,
  Empty,
  classes,
} from './shared.jsx'
import { countdown, dateOrder, dateKey, findDates, suggestions } from '../common/context.js'

export function shortDate(value, today) {
  return new Date(value + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    weekday: 'short',
    timeZone: 'UTC',
    ...(value.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}),
  })
}
export function dateLine(d, today) {
  return shortDate(d.day, today) + (d.clock ? ' · ' + d.clock + ' ' + profile.timeZone : '')
}
export function activeDates(dates, today) {
  return dates
    .filter((d) => !d.done)
    .sort((a, b) => {
      const oldA = a.day < today,
        oldB = b.day < today
      return oldA !== oldB ? (oldA ? 1 : -1) : oldA ? -dateOrder(a, b) : dateOrder(a, b)
    })
}
function DateRow({ item: d, small = false }) {
  const { projects, now, modal, saveDate, notify, posts, openPost } = useOrbit()
  const today = now.slice(0, 10)
  const project = projects.find((p) => p.id === d.projectId)
  const post = posts.find((p) => p.id === d.postId)
  const late = d.day + 'T' + (d.clock || '23:59') < now
  const { run, busy, error } = useBusy()
  const edit = () => modal({ type: 'date', item: d })
  return (
    <div className={classes('day-row', d.done && 'is-complete', d.suggestion && 'suggestion')}>
      <div className="day-line">
        <button
          className="day-edit"
          onClick={edit}
          aria-label={(d.suggestion ? 'Review ' : 'Edit ') + d.title}
        >
          <span className={classes('day-badge', late && 'past', d.day === today && 'today')}>
            {d.done ? <Check size={18} /> : countdown(d.day, today)}
          </span>
          <span className="day-info">
            <strong>{d.title}</strong>
            <small>
              {dateLine(d, today)}
              {d.suggestion ? ' · Suggested' : ''}
            </small>
          </span>
        </button>
        {d.suggestion ? (
          <IconButton label={'Track ' + d.title} onClick={edit}>
            <CalendarPlus size={19} />
          </IconButton>
        ) : small ? (
          <IconButton label={'Edit date ' + d.title} onClick={edit}>
            <Pencil size={16} />
          </IconButton>
        ) : (
          <IconButton
            label={(d.done ? 'Reopen ' : 'Complete ') + d.title}
            className="date-check"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await saveDate({ ...d, done: !d.done })
                notify(d.done ? 'Date reopened' : 'Date completed')
              })
            }
          >
            <Check size={17} />
          </IconButton>
        )}
      </div>
      {!small && (project || post) && (
        <div className="day-relations">
          {project && <a href={'#project/' + project.id}>{project.title}</a>}
          {post && (
            <button onClick={() => openPost(post, true)}>
              <ExternalLink size={13} />
              {post.title}
            </button>
          )}
        </div>
      )}
      <ErrorLine text={error} />
    </div>
  )
}

export function DateGroup({ project, dashboard = false }) {
  const { dates, posts, now, modal, widgets } = useOrbit()
  const today = now.slice(0, 10)
  const list = activeDates(project ? dates.filter((d) => d.projectId === project.id) : dates, today)
  const guesses = dashboard
    ? suggestions(posts, dates, today, widgets.hiddenDates.value).filter(
        (d) => !d.clock || d.day + 'T' + d.clock >= now,
      )
    : []
  const visible = dashboard
    ? [...list.filter((d) => d.day >= today), ...guesses, ...list.filter((d) => d.day < today)].slice(
        0,
        3,
      )
    : list
  return (
    <section className={dashboard ? 'dash-block dash-days' : 'project-dates'}>
      <div className="dash-section-head">
        <h2>{dashboard ? <a href="#dates">D-day</a> : 'D-day'}</h2>
        <div>
          {dashboard && (
            <a href="#dates" className="text-button">
              View all
            </a>
          )}
          {!project?.archived && (
            <IconButton
              label="Add D-day"
              className="mini-add"
              onClick={() => modal({ type: 'date', project })}
            >
              <Plus size={18} />
            </IconButton>
          )}
        </div>
      </div>
      {visible.length ? (
        visible.map((d, i) => <DateRow item={d} key={d.id || 's' + i} small />)
      ) : !project?.archived ? (
        <button className="date-empty" onClick={() => modal({ type: 'date', project })}>
          <CalendarPlus size={22} />
          Track a deadline or event
        </button>
      ) : (
        <p className="hint">No upcoming dates.</p>
      )}
    </section>
  )
}
export function DatesPage() {
  const { dates, posts, modal, now, widgets, saveWidget, notify } = useOrbit()
  const { run, busy, error } = useBusy()
  const today = now.slice(0, 10)
  const active = activeDates(dates, today)
  const done = dates.filter((d) => d.done).sort((a, b) => -dateOrder(a, b))
  const possibilities = suggestions(posts, dates, today).filter(
    (d) => !d.clock || d.day + 'T' + d.clock >= now,
  )
  const guesses = possibilities.filter((d) => !widgets.hiddenDates.value.includes(dateKey(d)))
  return (
    <>
      <SectionHead name="D-day">
        <button className="button small primary" onClick={() => modal({ type: 'date' })}>
          <Plus size={17} />
          Add D-day
        </button>
      </SectionHead>
      <div className="dates-page">
        <p className="hint">Dates use {profile.timeZone}. D-Day is today and D+1 was yesterday.</p>
        {possibilities.length > guesses.length && (
          <button
            className="text-button"
            disabled={busy}
            onClick={() =>
              run(async () => {
                await saveWidget('hiddenDates', [])
                notify('Date suggestions restored')
              })
            }
          >
            Restore hidden suggestions ({possibilities.length - guesses.length})
          </button>
        )}
        <ErrorLine text={error} />
        {!active.length && !guesses.length && !done.length && (
          <Empty icon={CalendarDays} title="Keep an important date in sight">
            Add a launch, meeting or deadline to your dashboard.
          </Empty>
        )}
        {[
          ['Upcoming', active.filter((d) => d.day >= today)],
          ['Past dates', active.filter((d) => d.day < today)],
          ['Suggested from posts', guesses],
          ['Completed', done],
        ].map(
          ([label, items]) =>
            items.length > 0 && (
              <section key={label}>
                <h2>{label}</h2>
                {label === 'Suggested from posts' && (
                  <p className="hint">Review the title and time before tracking a date.</p>
                )}
                {items.map((d, i) => (
                  <DateRow key={d.id || 's' + i} item={d} />
                ))}
              </section>
            ),
        )}
      </div>
    </>
  )
}

export function DateDialog({ item, project, post, onClose }) {
  const { now, saveDate, projects, posts, notify, widgets, saveWidget } = useOrbit()
  const { run, busy, error } = useBusy()
  const today = now.slice(0, 10)
  const suggested = useRef(item || (post ? findDates(post).find((d) => d.day >= today) : null)).current
  const request = useRef(crypto.randomUUID())
  const [form, set] = useState(() => ({
    title: suggested?.title || post?.title || '',
    day: suggested?.day || today,
    clock: suggested?.clock || '',
    projectId: suggested?.projectId || project?.id || '',
    postId: suggested?.postId || post?.id || '',
    done: suggested?.done || false,
  }))
  const [confirm, ask] = useState(false)
  const field = (name) => ({
    value: form[name],
    onChange: (e) => {
      set({ ...form, [name]: e.target.value })
      ask(false)
    },
  })
  const change = (remove) =>
    run(async () => {
      await saveDate(
        { ...form, id: item?.id, version: item?.version, requestId: request.current },
        remove,
      )
      onClose()
      notify(remove ? 'Date removed' : item?.id ? 'Date updated' : 'D-day added')
    })
  return (
    <Modal title={item?.id ? 'Edit D-day' : 'Add D-day'} onClose={busy ? () => {} : onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          change(false)
        }}
      >
        {suggested?.excerpt && (
          <blockquote className="date-source">
            <strong>From your post</strong>
            {suggested.excerpt}
          </blockquote>
        )}
        <label>
          Title
          <input
            {...field('title')}
            maxLength={110}
            required
            data-autofocus
            placeholder="Project deadline"
          />
        </label>
        <div className="two-fields">
          <label>
            Date
            <input aria-label="D-day date" type="date" required {...field('day')} />
          </label>
          <label>
            Time in {profile.timeZone} (optional)
            <input aria-label="D-day time" type="time" {...field('clock')} />
          </label>
        </div>
        <label>
          Project
          <Select aria-label="D-day project" {...field('projectId')}>
            <option value="">No project</option>
            {projects
              .filter((p) => !p.archived || p.id === form.projectId)
              .map((p) => (
                <option value={p.id} key={p.id}>
                  {p.title}
                </option>
              ))}
          </Select>
        </label>
        <label>
          Related material
          <Select aria-label="D-day material" {...field('postId')}>
            <option value="">No material</option>
            {posts
              .filter((p) => !p.archived || p.id === form.postId)
              .map((p) => (
                <option value={p.id} key={p.id}>
                  {p.title}
                </option>
              ))}
          </Select>
        </label>
        {item?.id && (
          <label className="date-done">
            <input
              type="checkbox"
              checked={form.done}
              onChange={(e) => set({ ...form, done: e.target.checked })}
            />
            Completed
          </label>
        )}
        <ErrorLine text={error} />
        {confirm ? (
          <div className="confirm-row">
            Remove this date?
            <button
              className="button small danger"
              type="button"
              disabled={busy}
              onClick={() => change(true)}
            >
              Remove
            </button>
            <button className="button small" type="button" onClick={() => ask(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div className="form-foot">
            {item?.suggestion && (
              <button
                type="button"
                className="text-button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const previous = widgets.hiddenDates.value.filter((k) => k.slice(0, 10) >= today)
                    await saveWidget('hiddenDates', [...previous, dateKey(item)].slice(-500))
                    onClose()
                    notify('Suggestion hidden · Restore in D-day')
                  })
                }
              >
                Hide suggestion
              </button>
            )}
            {item?.id && (
              <IconButton label="Remove date" className="danger" onClick={() => ask(true)}>
                <Trash2 size={18} />
              </IconButton>
            )}
            <Submit disabled={!form.title.trim() || !form.day} busy={busy}>
              {item?.id ? 'Save changes' : 'Add D-day'}
            </Submit>
          </div>
        )}
      </form>
    </Modal>
  )
}
