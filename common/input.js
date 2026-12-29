// Catch accidental pastes before instructions become visible to another client.
// This covers recognizable formats only. It is not a general secret detector.
export function containsCredential(value) {
  return (
    /\b(?:orb_(?:owner|agent|refresh)_|github_pat_|gh[pousr]_|sk-(?:proj-|ant-)?|xox[baprs]-)[\w-]{23,}/.test(
      value,
    ) ||
    /\bBearer\s+[a-zA-Z0-9_.-]{24,}/i.test(value) ||
    /-----BEGIN (?:RSA |OPENSSH |EC |DSA |ENCRYPTED )?PRIVATE KEY-----/.test(value) ||
    /https?:\/\/[^/\s<>"']+:[^/\s<>"']+@/i.test(value)
  )
}

export class InputError extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
export const requireValue = (ok, message, status) => {
  if (!ok) throw new InputError(message, status)
}
export const obj = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
export function str(value, key, max, required = false) {
  if (value == null && !required) return ''
  requireValue(typeof value === 'string', key + ' must be text.')
  const v = value.replace(/\r\n?/g, '\n').trim()
  requireValue(v.length <= max, key + ' must be ' + max + ' characters or fewer.')
  requireValue(v.length || !required, key + ' is required.')
  return v
}
