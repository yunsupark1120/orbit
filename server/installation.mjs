import { createServer } from 'node:net'
import { loopback } from './config.mjs'
import { canonical } from './private-files.mjs'

// Check the selected port only. Do not depend on platform-specific process tools,
// contact an existing service or open a wildcard listener for a dry run.
export function localAddress(host) {
  if (host === '0.0.0.0') return '127.0.0.1'
  if (host === '::') return '::1'
  return host
}
async function portState(cfg) {
  return new Promise((resolve) => {
    const probe = createServer((socket) => socket.destroy())
    probe.once('error', (error) =>
      resolve(
        error.code === 'EADDRINUSE' ? 'occupied' : error.code === 'EACCES' ? 'restricted' : 'unknown',
      ),
    )
    probe.listen({ host: localAddress(cfg.host), port: cfg.port, exclusive: true }, () =>
      probe.close(() => resolve('available')),
    )
  })
}
export function reachability(origin) {
  return loopback(new URL(origin).hostname) ? 'host-only' : 'https'
}
export async function describeTarget(cfg, container) {
  const state = await portState(cfg)
  const local = reachability(cfg.origin) === 'host-only'
  const url = new URL(cfg.origin)
  const direct = local && !cfg.secure && !container
  const warnings = []
  if (state === 'occupied')
    warnings.push(
      'An existing listener owns this port. Verify it before starting another process. Do not stop an unknown service.',
    )
  if (state === 'restricted' || state === 'unknown')
    warnings.push('Could not confirm port availability. Review the bind address and port permissions.')
  if (direct && Number(url.port || 80) !== cfg.port)
    warnings.push(
      'The local origin and listener use different ports. Check ORBIT_PORT and ORBIT_ORIGIN or confirm the proxy mapping.',
    )
  if (local)
    warnings.push(
      'This URL opens on the installation host only. A remote shell or container has its own localhost. Confirm where the owner will open Orbit.',
    )
  else
    warnings.push(
      'Verify the HTTPS route from the owner’s device. An internal listener check cannot confirm the public route.',
    )
  return {
    host: cfg.host,
    port: cfg.port,
    portState: state,
    portScope: container ? 'container' : 'host',
    dataDirectory: canonical(cfg.data),
    access: reachability(cfg.origin),
    warnings,
  }
}

export function handoff(origin, step, { container = false, listener = false, remote = false } = {}) {
  const local = reachability(origin) === 'host-only'
  const access = local
    ? 'Open ' + origin + ' on the installation host. Other devices have their own localhost.'
    : (listener ? 'The installer checked only the internal listener. ' : '') +
      'Check ' +
      origin +
      ' from your device.'
  if (step === 'trial')
    return {
      access: reachability(origin),
      step,
      message:
        access +
        ' This is a temporary setup trial. Use Get setup code to rehearse browser approval. No key or account will be created. Stop the trial with Ctrl+C when done.',
    }
  const command = container ? 'docker compose exec orbit npm run owner' : 'npm run owner'
  const terminal = remote
    ? 'For Node use npm run owner. For Compose use docker compose exec orbit npm run owner.'
    : 'Run ' + command + '.'
  const action = {
    prepare: 'Have the installer run setup in this workspace first.',
    'private-terminal':
      'In the project folder on the server, use a private terminal. ' +
      terminal +
      ' Save the owner key privately and reload to sign in. Never send the key in chat.',
    browser:
      'Select Get setup code. Send only the setup code to your installer in your private conversation. After approval, select Finish setup in that browser. Save the owner key privately.',
    none: 'Sign in with your existing owner key. Keep it out of chat.',
  }[step]
  const lifecycle = remote
    ? 'Confirm how the installer runs this service. A foreground server stops when its session ends.'
    : container
      ? 'Compose keeps the data in its volume. Use docker compose stop and docker compose up -d on the same host.'
      : 'A foreground server stops when its session ends. Use Ctrl+C to stop it and npm start in the same folder and environment to restart it.'
  return {
    access: reachability(origin),
    step,
    ...(step === 'private-terminal' && !remote ? { ownerCommand: command } : {}),
    message: [access, action, lifecycle].join(' '),
  }
}
