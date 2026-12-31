// Fictional data shared by the parser and phone-size interaction tests.
export const snapshot = {
  kind: 'note',
  topic: 'Job search',
  title: 'Job application tracker · Friday',
  body: [
    'Next deadline: Finish the portfolio by Friday afternoon.',
    'In testing/interview (1)',
    '- Northstar Labs, Product Engineer, Remote. Passed the first screen. Next: choose a time for the onsite.',
    'Submitted, waiting to hear back (2)',
    '- Indigo Research, Research Intern, Speech, Toronto. Applied last week. Next: follow up on Monday.',
    '- Oak Studio | Product Designer | London | Check the recruiter’s email | 2027-04-12 | https://example.org/role',
    'Waiting on your step (3)',
    '- Atlas Studio, Product Design Intern, Amsterdam. Draft saved. Next: Attach two projects to your portfolio and confirm availability.',
    '- Northstar Labs, Applied Machine Learning Engineer, Berlin. Draft ready. Next: Choose a start date.',
    '- Oak Studio, Design Engineer, Remote. Portfolio sent. Next: Record a short walkthrough.',
    'On hold (work permit) (1)',
    '- Brook & Co, Software Engineer, Vancouver. Postponed.',
    'Found, not applied (12)',
    '- Europe 8, North America 4. Waiting for a shortlist.',
    'Watching (not open yet)',
    '- Summer engineering internships.',
    'Rejected (2)',
    '- Two roles closed.',
    'Dropped: One expired listing.',
    'What changed since the last update: A new design role opened.',
  ].join('\n'),
  cards: [
    { title: 'Next deadline', text: 'Finish the portfolio by Friday afternoon.' },
    { title: 'Follow-ups', text: 'Monday morning, check the two open requests.' },
  ],
}
export const partial = {
  kind: 'note',
  topic: 'Job search',
  title: 'Job tracker update · Saturday',
  body: 'Waiting on you:\n- Atlas Studio, Product Design Intern, Amsterdam. One additional document requested.',
}
