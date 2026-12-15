import { useState, useEffect, memo } from 'react'
import { LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, ReferenceLine } from 'recharts'
import { api } from '../api'

function kColor(k) {
  if (k >= 5) return '#ff4d4d'
  if (k >= 4) return '#e0b030'
  if (k >= 3) return '#e0b030'
  return '#7affb2'
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  return (
    <div style={{
      background: '#0e0e0e', border: '1px solid #2a2a2a',
      borderRadius: 6, padding: '10px 14px', fontFamily: 'var(--font-mono)' }}>
      <div style={{ fontSize: 12, color: '#8a8a8a', marginBottom: 6 }}>{label}</div>
      {payload.map(p => (
        <div key={p.dataKey} style={{ fontSize: 13, color: p.color, marginBottom: 2 }}>
          {p.name}: <strong>{p.value}</strong>
        </div>
      ))}
    </div>
  )
}

function paddedDomain(rows, key) {
  const vals = rows.map(r => Number(r[key])).filter(v => Number.isFinite(v))
  if (!vals.length) return [0, 1]
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  const span = hi - lo
  const pad = span < 1 ? 8 : Math.max(span * 0.25, 1)
  return [Math.floor(lo - pad), Math.ceil(hi + pad)]
}

const axisTick = { fill: '#8a8a8a', fontSize: 12, fontFamily: 'monospace' }

const SolarHistory = memo(function SolarHistory() {
  const [data, setData] = useState([])
  const [loading, setLoading] = useState(false)
  const [view, setView] = useState('sfi')

  useEffect(() => {
    setLoading(true)
    api.get('/solar/history?hours=48')
      .then(r => {
        const rows = r.readings || []
        const readings = rows.map((row, i) => {
          const d = new Date(row.timestamp)
          const label = Number.isNaN(d.getTime())
            ? String(i)
            : d.toISOString().slice(11, 16) + 'Z'
          return {
            ...row,
            i,
            label,
            sfi: Number(row.sfi),
            k_index: Number(row.k_index),
            ssn: Number(row.ssn),
          }
        })
        setData(readings)
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  if (loading) return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginTop: 14 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>Loading solar history...</div>
    </div>
  )

  if (!data.length) return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginTop: 14 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>
        No solar history stored yet.
      </div>
    </div>
  )

  const latest = data[data.length - 1]
  const btnStyle = (active) => ({
    fontFamily: 'var(--font-mono)', fontSize: 12,
    background: active ? '#7affb220' : 'var(--bg2)',
    border: `1px solid ${active ? 'var(--teal)' : 'var(--border)'}`,
    color: active ? 'var(--teal)' : 'var(--muted)',
    padding: '4px 12px', borderRadius: 4, cursor: 'pointer'
  })

  return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 8 }}>
        <div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>
            Solar history · 48h
          </div>
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text)', marginTop: 2 }}>
            SFI {latest?.sfi} · K {latest?.k_index} · SSN {latest?.ssn}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button onClick={() => setView('sfi')} style={btnStyle(view === 'sfi')}>SFI</button>
          <button onClick={() => setView('kp')} style={btnStyle(view === 'kp')}>K-index</button>
          <button onClick={() => setView('ssn')} style={btnStyle(view === 'ssn')}>SSN</button>
        </div>
      </div>

      {view === 'sfi' && (
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
            <XAxis dataKey="i" tick={axisTick} minTickGap={32}
              tickFormatter={(i) => data[i]?.label || ''} />
            <YAxis tick={axisTick} domain={paddedDomain(data, 'sfi')} width={40} />
            <Tooltip content={<CustomTooltip />} labelFormatter={(i) => data[i]?.label || ''} />
            <Line type="monotone" dataKey="sfi" stroke="#7affb2" dot={false} strokeWidth={2}
              name="SFI" isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      )}

      {view === 'kp' && (
        <ResponsiveContainer width="100%" height={180}>
          <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
            <XAxis dataKey="i" tick={axisTick} minTickGap={32}
              tickFormatter={(i) => data[i]?.label || ''} />
            <YAxis tick={axisTick} domain={[0, 9]} width={40} />
            <Tooltip content={<CustomTooltip />} labelFormatter={(i) => data[i]?.label || ''} />
            <ReferenceLine y={5} stroke="#ff4d4d55" strokeDasharray="4 4" />
            <Bar dataKey="k_index" name="K-index" isAnimationActive={false}>
              {data.map((d, i) => <Cell key={i} fill={kColor(d.k_index)} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      )}

      {view === 'ssn' && (
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1a1a1a" />
            <XAxis dataKey="i" tick={axisTick} minTickGap={32}
              tickFormatter={(i) => data[i]?.label || ''} />
            <YAxis tick={axisTick} domain={paddedDomain(data, 'ssn')} width={40} />
            <Tooltip content={<CustomTooltip />} labelFormatter={(i) => data[i]?.label || ''} />
            <Line type="monotone" dataKey="ssn" stroke="#e0b030" dot={false} strokeWidth={2}
              name="SSN" isAnimationActive={false} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      )}

      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--dim)', marginTop: 8, textAlign: 'right' }}>
        Source: NOAA SWPC · UTC
      </div>
    </div>
  )
})

export default SolarHistory
