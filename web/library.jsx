import { SaveButton, CollectionShelf, useInteractions } from './interactions.jsx'
import React, { useRef, useState } from 'react'
import { Pin, LayoutGrid, List, SlidersHorizontal } from 'lucide-react'
import {
  Search,
  Plus,
  Paperclip,
  Files,
  Download,
  Bookmark,
  FileText,
  Link2,
  Clapperboard,
  Sunrise,
  Image as Picture,
  BookOpen,
  MessageCircleQuestion,
  X,
} from 'lucide-react'
import {
  useOrbit,
  SectionHead,
  Modal,
  IconButton,
  Select,
  Empty,
  Submit,
  ErrorLine,
  useBusy,
  allText,
  mediaPath,
  backdrop,
  classes,
} from './shared.jsx'
import { githubRefs } from '../common/context.js'

export function AskButton({ post, slide = 0, compact = false }) {
  const { modal } = useOrbit()
  return (
    <button
      className={classes('ask-action', compact && 'icon-btn')}
      aria-label={'Ask about ' + post.title}
      title="Ask about this post"
      onClick={() => modal({ type: 'ask', post, slide })}
    >
      <MessageCircleQuestion size={18} />
      {!compact && <span>Ask</span>}
    </button>
  )
}
export function FileLink({ post: p }) {
  if (!p.fileId) return null
  return (
    <a className="file-download" href={mediaPath(p.fileId)} download={p.fileName}>
      <FileText size={21} />
      <span>
        <strong>{p.fileName}</strong>
        <small>
          {p.fileSize > 1048576
            ? (p.fileSize / 1048576).toFixed(1) + ' MB'
            : Math.ceil(p.fileSize / 1024) + ' KB'}{' '}
          · Download
        </small>
      </span>
      <Download size={18} />
    </a>
  )
}
function materialType(p) {
  if (p.fileId) return [p.fileMime === 'application/pdf' ? 'PDF' : 'Text file', FileText]
  if (p.kind === 'video') return ['Video', Clapperboard]
  if (p.kind === 'short') return ['Short', Clapperboard]
  if (p.kind === 'briefing') return ['Daily brief', Sunrise]
  if (p.library && p.coverId) return ['Image', Picture]
  if (p.library && p.sources.length) return ['Link', Link2]
  return ['Note', BookOpen]
}
export function ItemIcon({ post: p }) {
  const img = backdrop(p)
  const [, Icon] = materialType(p)
  return (
    <span className={classes('resource-icon', img && 'has-image', p.fileId && 'file-icon')}>
      {img ? <img src={img} alt="" loading="lazy" /> : <Icon size={21} />}
    </span>
  )
}
export function MaterialRow({ post: p, dense = false, pinned = false }) {
  const { openPost, projects, mark } = useOrbit()
  const [kind] = materialType(p)
  const project = projects.find((q) => !q.archived && q.links.includes(p.id))
  return (
    <div className={classes('resource-row', dense && 'dense')}>
      <button className="resource-open" onClick={() => openPost(p)}>
        <ItemIcon post={p} />
        <span>
          <strong>{p.title}</strong>
          <small>{[...new Set([kind, project?.title || p.topic].filter(Boolean))].join(' · ')}</small>
        </span>
      </button>
      {(!dense || pinned) && (
        <IconButton
          label={p.pinnedAt ? 'Unpin post' : 'Pin post'}
          aria-pressed={!!p.pinnedAt}
          className="row-pin"
          onClick={() =>
            mark(p.id, { pinned: !p.pinnedAt }, p.pinnedAt ? 'Post unpinned' : 'Pinned to your library')
          }
        >
          <Pin size={17} fill={p.pinnedAt ? 'currentColor' : 'none'} />
        </IconButton>
      )}
      {!dense && <SaveButton post={p} label="Save material" />}
      <AskButton post={p} compact={dense} />
    </div>
  )
}
const layoutKey = 'orbit-library-view'
function libraryView() {
  try {
    return window.localStorage.getItem(layoutKey) === 'grid'
  } catch {
    return false
  }
}
function MaterialTile({ post: p }) {
  const { openPost } = useOrbit()
  const [kind, Icon] = materialType(p)
  return (
    <article className="material-tile">
      <button className="tile-open" onClick={() => openPost(p)} aria-label={'Open ' + p.title}>
        <ItemIcon post={p} />
        <strong>{p.title}</strong>
        <span>
          <Icon size={14} />
          {kind}
          {!!p.pinnedAt && <Pin size={14} fill="currentColor" aria-label="Pinned" />}
        </span>
      </button>
      <SaveButton post={p} label={'Save ' + p.title} />
    </article>
  )
}
const filters = [
  ['all', 'All'],
  ['pinned', 'Pinned'],
  ['saved', 'Saved'],
  ['files', 'Files'],
  ['links', 'Links'],
  ['github', 'GitHub'],
  ['note', 'Notes'],
  ['briefing', 'Briefs'],
  ['short', 'Shorts'],
  ['video', 'Videos'],
]
export function Library() {
  const { index, groups } = useInteractions()
  const [collection, select] = useState('')
  const [grid, setGrid] = useState(libraryView)
  const [more, expand] = useState(false)
  const changeView = () => {
    setGrid(!grid)
    try {
      window.localStorage.setItem(layoutKey, !grid ? 'grid' : 'list')
    } catch {}
  }
  const current = groups.find((g) => g.id === collection)
  const { posts, projects, param, modal, go } = useOrbit()
  const [q, setQuery] = useState(''),
    [project, setProject] = useState(''),
    [order, sort] = useState('new')
  const [filter, pick] = useState(filters.some(([key]) => key === param) ? param : 'all')
  const filtered = !!project || order !== 'new'
  const myProject = projects.find((proj) => proj.id === project)
  const words = q.toLocaleLowerCase().trim().split(/\s+/)
  const items = posts.filter((p) => {
    if (p.archived || (myProject && !myProject.links.includes(p.id))) return false
    if (filter === 'files' && !(p.fileId || p.coverId || p.videoId)) return false
    if (filter === 'saved' && (!p.saved || (current && !index.get(p.id)?.groups.includes(collection))))
      return false
    if (filter === 'pinned' && !p.pinnedAt) return false
    if (filter === 'links' && !p.sources.length) return false
    if (filter === 'github' && !githubRefs(p).length) return false
    if (['note', 'briefing', 'short', 'video'].includes(filter) && p.kind !== filter) return false
    const text = allText(p)
    return words.every((w) => text.includes(w))
  })
  if (filter === 'saved' && order === 'new')
    items.sort((a, b) => (index.get(b.id)?.at || 0) - (index.get(a.id)?.at || 0))
  if (filter === 'pinned' && order === 'new') items.sort((a, b) => b.pinnedAt - a.pinnedAt)
  if (order === 'title') items.sort((a, b) => a.title.localeCompare(b.title))
  if (order === 'updated') items.sort((a, b) => b.updated - a.updated)
  return (
    <>
      <SectionHead name="Library">
        <button className="button small primary" onClick={() => modal({ type: 'material' })}>
          <Plus size={16} />
          Add material
        </button>
      </SectionHead>
      <div className="library-tools">
        <div className="library-search">
          <div className="search-field">
            <Search size={19} />
            <input
              type="search"
              placeholder="Search your library"
              aria-label="Search library"
              value={q}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <IconButton
            label="Sort and filter"
            aria-expanded={more}
            aria-controls="material-filters"
            className={more || filtered ? 'filtering' : ''}
            onClick={() => expand(!more)}
          >
            <SlidersHorizontal size={20} />
          </IconButton>
        </div>
        <div className="filter-chips" role="group" aria-label="Material type">
          {filters.map(([id, title]) => (
            <button
              key={id}
              aria-pressed={id === filter}
              onClick={(e) => {
                pick(id)
                e.currentTarget.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
              }}
            >
              {title}
            </button>
          ))}
        </div>
        {!more && filtered && (
          <div className="applied-filters">
            <button type="button" onClick={() => expand(true)}>
              {[
                myProject?.title,
                order === 'updated' ? 'Last edited' : order === 'title' ? 'Title A–Z' : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </button>
            <IconButton
              label="Clear sort and project"
              onClick={() => {
                setProject('')
                sort('new')
              }}
            >
              <X size={16} />
            </IconButton>
          </div>
        )}
        <div className="library-selects" id="material-filters" hidden={!more}>
          <Select
            aria-label="Filter by project"
            value={project}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="">All projects</option>
            {projects
              .filter((p) => !p.archived)
              .map((p) => (
                <option value={p.id} key={p.id}>
                  {p.title}
                </option>
              ))}
          </Select>
          <Select aria-label="Sort materials" value={order} onChange={(e) => sort(e.target.value)}>
            <option value="new">
              {filter === 'pinned'
                ? 'Recently pinned'
                : filter === 'saved'
                  ? 'Recently saved'
                  : 'Newest first'}
            </option>
            <option value="updated">Last edited</option>
            <option value="title">Title A–Z</option>
          </Select>
          {filtered && more && (
            <IconButton
              label="Clear sort and project"
              onClick={() => {
                setProject('')
                sort('new')
                expand(false)
              }}
            >
              <X size={17} />
            </IconButton>
          )}
        </div>
      </div>
      {filter === 'saved' && <CollectionShelf active={current?.id} onPick={select} />}
      <div className="library-caption">
        <span aria-live="polite">
          {items.length} {items.length === 1 ? 'item' : 'items'}
        </span>
        <button className="text-button" onClick={() => go('saved')}>
          Saved &amp; archived
        </button>
        <IconButton label={grid ? 'List view' : 'Grid view'} onClick={changeView}>
          {grid ? <List size={20} /> : <LayoutGrid size={19} />}
        </IconButton>
      </div>
      {items.length ? (
        grid ? (
          <div className="material-grid">
            {items.map((p) => (
              <MaterialTile key={p.id} post={p} />
            ))}
          </div>
        ) : (
          items.map((p) => <MaterialRow post={p} key={p.id} />)
        )
      ) : filter === 'saved' && !q.trim() && !project ? (
        <Empty
          icon={Bookmark}
          title={current ? 'This collection is empty' : 'Save something for later'}
          action={
            current ? (
              <button className="button" onClick={() => select('')}>
                All bookmarks
              </button>
            ) : (
              <a href="#feed" className="button">
                Explore feed
              </a>
            )
          }
        >
          {current
            ? 'Tap + to add saved posts or hold a bookmark on any post.'
            : 'Tap the bookmark on any post, video or material to find it here.'}
        </Empty>
      ) : (
        <Empty
          icon={Files}
          title="No matching materials"
          action={
            <button
              className="button"
              onClick={() => {
                setQuery('')
                setProject('')
                pick('all')
              }}
            >
              Clear filters
            </button>
          }
        >
          Try a different keyword, project or format.
        </Empty>
      )}
    </>
  )
}

const types = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/markdown',
  markdown: 'text/markdown',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}
export function MaterialDialog({ post: p, project, onClose, incoming }) {
  const { notify, mutate, update, load, projects, topics } = useOrbit()
  const { error, busy, run, setError } = useBusy()
  const requestId = useRef(crypto.randomUUID()),
    cached = useRef(null)
  const [form, set] = useState({
    title: p?.title || incoming?.title || '',
    body: p?.body || incoming?.body || '',
    url: p?.sources?.[0] || incoming?.url || '',
    topic: p?.topic || '',
    projectId: project?.id || '',
  })
  const [picked, choose] = useState(null),
    [removed, remove] = useState(false)
  const change = (name) => ({
    value: form[name],
    onChange: (e) => set({ ...form, [name]: e.target.value }),
  })
  const existing = !removed && (p?.fileName || (p?.coverId ? 'Current image' : ''))
  const filename = picked?.name || existing
  const pick = async (file) => {
    if (!file) return
    const mime = types[file.name.split('.').pop().toLowerCase()]
    if (!mime) return setError('Choose a PDF, TXT, Markdown, PNG, JPEG or WebP file.')
    if (!file.size || file.size > (mime.startsWith('text/') ? 1 : 48) * 1024 * 1024)
      return setError('Choose a non-empty file up to 48 MB. Text files can be up to 1 MB.')
    setError('')
    cached.current = null
    const blob = file.slice(0, file.size, mime)
    let body = ''
    if (mime.startsWith('text/') && !form.body) {
      try {
        body = (await blob.text()).slice(0, 15000)
      } catch {
        return setError('Unable to read this text file.')
      }
    }
    choose({ name: file.name.slice(0, 180), blob })
    set((f) => ({
      ...f,
      title: f.title || file.name.replace(/\.[^.]+$/, '').slice(0, 110),
      body: f.body || body,
    }))
  }
  function submit(e) {
    e.preventDefault()
    run(async () => {
      const url = form.url.trim()
      if (url && !/^https:\/\//i.test(url)) throw Error('Use an HTTPS link.')
      const data = {
        ...p,
        kind: 'note',
        library: true,
        title: form.title,
        body: form.body,
        topic: form.topic.trim() || 'Materials',
        sources: [...(url ? [url] : []), ...(p?.sources?.slice(1) || [])],
        cover: p?.cover || 'sea',
        projectId: form.projectId,
        requestId: requestId.current,
      }
      if (removed || picked) {
        delete data.fileId
        delete data.fileName
        delete data.coverId
      }
      if (picked) {
        if (!cached.current) cached.current = await mutate('/api/media', { file: picked.blob })
        if (picked.blob.type.startsWith('image/')) data.coverId = cached.current.id
        else {
          data.fileId = cached.current.id
          data.fileName = picked.name
        }
      }
      const result = await mutate(p ? '/api/posts/' + p.id : '/api/posts', {
        method: p ? 'PUT' : 'POST',
        data,
      })
      update(result)
      onClose()
      notify(p ? 'Material updated' : 'Saved to Library')
      if (data.projectId) await load(true)
    })
  }
  return (
    <Modal
      title={p ? 'Edit material' : incoming ? 'Save to library' : 'Add material'}
      onClose={busy ? () => {} : onClose}
    >
      <form className="form" onSubmit={submit}>
        {incoming && (
          <p className="hint">
            {incoming.blank
              ? 'Paste the text or link to continue. Nothing has been saved.'
              : incoming.warning || 'Review the link and notes before saving to your private library.'}
          </p>
        )}
        <div className="upload-wrap">
          <label className={classes('upload', filename && 'has-file')}>
            <Paperclip size={19} />
            <span>{filename || 'Upload PDF, text, Markdown or image'}</span>
            <input
              type="file"
              aria-label="Choose file"
              accept=".pdf,.txt,.md,.markdown,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                pick(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          {filename && (
            <IconButton
              label="Remove attachment"
              onClick={() => {
                choose(null)
                remove(true)
                cached.current = null
              }}
            >
              <X size={17} />
            </IconButton>
          )}
        </div>
        <label>
          Link
          <input type="url" placeholder="https://" {...change('url')} maxLength={1250} />
        </label>
        <label>
          Title
          <input {...change('title')} placeholder="Name this material" required maxLength={110} />
        </label>
        <label>
          Notes
          <textarea
            rows={4}
            {...change('body')}
            placeholder="Key points to remember or ask about…"
            maxLength={15000}
          />
        </label>
        <div className="two-fields">
          <label>
            Topic
            <input {...change('topic')} placeholder="Materials" list="material-topics" maxLength={36} />
            <datalist id="material-topics">
              {topics.map((t) => (
                <option key={t} value={t} />
              ))}
            </datalist>
          </label>
          {!p && (
            <label>
              Project
              <Select aria-label="Material project" {...change('projectId')}>
                <option value="">No project</option>
                {projects
                  .filter((proj) => !proj.archived)
                  .map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.title}
                    </option>
                  ))}
              </Select>
            </label>
          )}
        </div>
        <p className="hint">
          Private to your library. Search and Ask use your notes and the first 15,000 characters
          imported from text files. Add notes for PDFs, images and links.
        </p>
        <ErrorLine text={error} />
        <div className="form-foot">
          <Submit
            busy={busy}
            disabled={!form.title.trim() || (!form.body.trim() && !form.url.trim() && !filename)}
          >
            {p ? 'Save changes' : 'Save material'}
          </Submit>
        </div>
      </form>
    </Modal>
  )
}
