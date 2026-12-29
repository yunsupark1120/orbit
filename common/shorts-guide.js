export const shortNotice =
  'For a short, teach one idea through a concrete example. Back claims with evidence, include captions or a transcript, and finish with a useful next step.'
export const shortsGuide = (preferences = '') =>
  [
    shortNotice +
      ' Use original or licensed media. Preview pacing and audio. For an edit, replace the media on the original item and preserve its link. A silent story may use two to eight cards instead.',
    preferences,
  ]
    .filter(Boolean)
    .join('\n\n')
