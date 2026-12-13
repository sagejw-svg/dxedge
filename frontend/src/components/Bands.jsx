import { CONDITION_COLOR } from '../bandScale'

const BARS = { excellent: 4, good: 3, fair: 2, poor: 1, closed: 0 }

function BandRow({ band, condition, note }) {
  const word = condition || 'closed'
  const ink = (word === 'closed' || word === 'poor') ? '#c4beb0' : (CONDITION_COLOR[word] || '#c4beb0')
  const bars = BARS[word] ?? 0
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: '48px 72px minmax(0, 1fr) 28px',
      alignItems: 'center', gap: 8, padding: '7px 10px',
      borderRadius: 6,
      background: word === 'closed' ? 'transparent' : `${ink}14`,
      border: '1px solid var(--border)',
    }}>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{band}</span>
      <span style={{
        fontFamily: 'var(--font-mono)', fontSize: 12, color: ink,
        textTransform: 'uppercase', letterSpacing: 0.4, textAlign: 'center'
      }}>{word}</span>
      <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.4, minWidth: 0 }}>{note || ''}</span>
      <div style={{ display: 'flex', gap: 2, alignItems: 'flex-end' }} aria-hidden="true">
        {[1, 2, 3, 4].map(i => (
          <div key={i} style={{ width: 4, height: 4 + i * 3, background: i <= bars ? ink : 'var(--bg2)', borderRadius: 1 }} />
        ))}
      </div>
    </div>
  )
}

export default function Bands({ report }) {
  if (!report?.bands) return null
  const hour = String(report.hour).padStart(2, '0')
  return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>
          Bands this hour · {hour}Z
        </div>
        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--dim)' }}>
          Same reading as the chart below
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        {report.bands.map(b => <BandRow key={b.band} {...b} />)}
      </div>
    </div>
  )
}
