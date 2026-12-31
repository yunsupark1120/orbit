import { localClock } from './profile.js'
export const categories = {
  comment: 'Comment replies',
  group: 'Group chat messages',
  briefing: 'Daily briefings',
  note: 'Notes & carousels',
  short: 'Shorts',
  video: 'Long videos',
  reply: 'Agent replies',
  project: 'Project changes',
  dates: 'D-day reminders',
  usage: 'Usage resets',
  storage: 'Storage warning',
}
export const defaults = {
  enabled: true,
  previews: false,
  quiet: false,
  start: '22:00',
  end: '08:00',
  lead: 1,
  ...Object.fromEntries(Object.keys(categories).map((k) => [k, true])),
}
export function silent(s, now) {
  const clock = localClock(now).slice(11, 16)
  return (
    s.quiet && (s.start < s.end ? clock >= s.start && clock < s.end : clock >= s.start || clock < s.end)
  )
}
