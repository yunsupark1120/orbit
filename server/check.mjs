export class CommandError extends Error {
  constructor(code, message, next) {
    super(message)
    this.code = code
    this.next = next
  }
}
export function expect(condition, code, message, next) {
  if (!condition) throw new CommandError(code, message, next)
}
