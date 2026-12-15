// Same cut points as backend/conditions.py condition_for().
// Poor is stone, not red. Red is reserved for a geomagnetic storm.

export function conditionFor(score) {
  if (score >= 0.70) return 'excellent'
  if (score >= 0.55) return 'good'
  if (score >= 0.35) return 'fair'
  if (score >= 0.08) return 'poor'
  return 'closed'
}

export const CONDITION_COLOR = {
  excellent: '#00ff9d',
  good: '#7affb2',
  fair: '#e0b030',
  poor: '#9a9488',
  closed: '#1c1c1c',
}

export function scoreColor(score) {
  return CONDITION_COLOR[conditionFor(score)] || CONDITION_COLOR.closed
}

export function scoreInk(score) {
  const name = conditionFor(score)
  if (name === 'closed' || name === 'poor') return '#c4beb0'
  return CONDITION_COLOR[name]
}
