import { call } from './client.mjs'
try {
  const guide = await call('orbit_posting_guide')
  // Only show identity and permissions. Instructions can contain sensitive preferences.
  console.log('Connected as', guide.author, 'with', guide.permissions.join(', '))
  console.log('Available tools', guide.availableTools.join(', '))
  if (process.argv.includes('--post')) {
    const result = await call('post_to_orbit', {
      kind: 'note',
      title: 'First note from my agent',
      body: 'The connection works. Choose a topic for the next briefing.',
      topic: 'Getting started',
      requestId: 'orbit-welcome-note',
    })
    console.log(result.created ? 'Posted' : 'Already posted', result.url)
  }
  if (process.argv.includes('--panel')) {
    const result = await call('report_orbit_panel', {
      key: 'example',
      title: 'Example panel',
      summary: 'This connection can update its own report.',
      observedAt: new Date().toISOString(),
      staleAfterHours: 24,
      rows: [
        { label: 'Connection', value: 'Verified' },
        { label: 'Next step', value: 'Choose a metric' },
      ],
    })
    console.log('Panel version', result.version, result.url)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
