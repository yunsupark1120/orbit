import { resetTimer } from './timer.js'
export const MODULES = {
  panels: 'Agent panels',
  brief: 'Latest brief',
  days: 'D-day',
  pins: 'Pinned posts',
  usage: 'Usage',
  projects: 'Projects',
  work: 'Project updates',
  jobs: 'Job tracker',
  github: 'GitHub mentions',
  materials: 'Recent materials',
  threads: 'Conversations',
  checklist: 'Focus list',
  scratch: 'Quick note',
  timer: 'Focus timer',
  shorts: 'Shorts',
  links: 'Shortcuts',
}
export const defaultLayout = {
  dashboard: [
    'brief',
    'days',
    'panels',
    'pins',
    'projects',
    'work',
    'materials',
    'checklist',
    'threads',
    'links',
  ],
  feed: ['pins'],
}
// A layout preset changes one page at a time. It never adds data or grants access.
export const layouts = {
  default: { title: 'Orbit defaults', ...defaultLayout },
  reading: {
    title: 'Reading',
    dashboard: ['brief', 'pins', 'materials', 'scratch', 'threads', 'days'],
    feed: ['pins', 'brief'],
  },
  projects: {
    title: 'Projects',
    dashboard: ['work', 'projects', 'days', 'checklist', 'github', 'materials', 'timer'],
    feed: ['work', 'days'],
  },
  reports: {
    title: 'Agent reports',
    dashboard: ['panels', 'brief', 'usage', 'work', 'days', 'threads'],
    feed: ['panels', 'pins'],
  },
  focus: { title: 'Focus', dashboard: ['checklist', 'timer', 'days', 'scratch'], feed: [] },
}
export function selectedLayout(surface, items) {
  return (
    Object.keys(layouts).find((key) => {
      const order = layouts[key][surface]
      return order.length === items.length && order.every((item, i) => item === items[i])
    }) || ''
  )
}

export const defaultWidgets = {
  jobSteps: { value: [], version: 0 },
  layout: { value: defaultLayout, version: 0 },
  scratch: { value: '', version: 0 },
  checklist: { value: [], version: 0 },
  hiddenDates: { value: [], version: 0 },
  timer: { value: resetTimer(), version: 0 },
  playback: { value: 1, version: 0 },
}
export const pinsOf = (posts) =>
  posts.filter((p) => !p.archived && p.pinnedAt).sort((a, b) => b.pinnedAt - a.pinnedAt)
