export const presets = [5, 15, 25, 50]
export const speeds = [0.85, 1, 1.1, 1.25, 1.5, 1.75, 2]
export const resetTimer = (minutes = 25) => ({ minutes, remaining: minutes * 60, end: 0 })
export function validTimer(value, now = Date.now()) {
  return (
    !!value &&
    presets.includes(value.minutes) &&
    Number.isSafeInteger(value.remaining) &&
    value.remaining >= 0 &&
    value.remaining <= value.minutes * 60 &&
    Number.isSafeInteger(value.end) &&
    value.end >= 0 &&
    value.end <= now + value.minutes * 60000 + 30000
  )
}
export function timerView(value, now = Date.now()) {
  const remaining = value.end ? Math.max(0, Math.ceil((value.end - now) / 1000)) : value.remaining
  return { minutes: value.minutes, remaining, end: remaining ? value.end : 0 }
}
export function focusAction(value, action, minutes, now = Date.now()) {
  const current = timerView(value, now)
  if (action === 'set' && minutes === undefined) return null
  if (action === 'set' || action === 'reset') return resetTimer(minutes ?? value.minutes)
  if (action === 'start') {
    const start = resetTimer(minutes ?? value.minutes)
    return { ...start, end: now + start.remaining * 1000 }
  }
  if (minutes !== undefined) return null
  if (action === 'pause' && current.end) return { ...current, end: 0 }
  if (action === 'resume' && !current.end && current.remaining)
    return { ...current, end: now + current.remaining * 1000 }
  return null
}
