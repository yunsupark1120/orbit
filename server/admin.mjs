import { configuration, loadLocalSettings } from './config.mjs'
import { localEnv } from '../scripts/local.mjs'
import { rotateOwner, issueAgent, listAgents, revoke } from './auth.mjs'
import { defaultScopes } from '../common/permissions.js'

process.umask(0o077)
const [command, name, grants] = process.argv.slice(2)
// Refuse before opening the database so redirected recovery commands cannot rotate
// access and then lose the only copy of a newly generated credential.
if (['init', 'agent', 'rotate'].includes(command) && !(process.stdin.isTTY && process.stdout.isTTY)) {
  console.error(
    'This command displays a credential and requires a private interactive terminal. For unattended installs use node scripts/orbit.mjs setup. See docs/setup.md.',
  )
  process.exit(1)
}
loadLocalSettings()
const cfg = configuration()
const env = localEnv(cfg.data)
try {
  if (command === 'init' || command === 'rotate') {
    const secret = rotateOwner(env.sql, command === 'rotate')
    console.log(
      'Save this owner key in your password manager now. It can only be displayed once.\n' +
        secret +
        '\n\nStart Orbit with npm start and visit ' +
        cfg.origin,
    )
  } else if (command === 'agent') {
    const result = issueAgent(env.sql, { name, scopes: grants ? grants.split(',') : defaultScopes })
    console.log('Store this private agent token now. It can only be displayed once.\n' + result.token)
  } else if (command === 'list')
    console.table(
      listAgents(env.sql).map((a) => ({
        id: a.id,
        name: a.name,
        kind: a.kind,
        scopes: a.scopes.join(','),
      })),
    )
  else if (command === 'revoke') {
    revoke(env.sql, name)
    console.log('Agent access revoked.')
  } else
    console.log('Use npm run admin -- init | rotate | list | agent <name> [read,publish] | revoke <id>')
} catch (e) {
  console.error(e.status ? e.message : 'Unable to update the local credentials store.')
  process.exitCode = 1
} finally {
  env.close()
}
