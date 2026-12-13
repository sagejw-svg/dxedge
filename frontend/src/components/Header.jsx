const mono = { fontFamily: 'var(--font-mono)' }

function statusLabel(wsStatus) {
  if (wsStatus === 'live') return { text: '● live', color: 'var(--teal)' }
  if (wsStatus === 'reconnecting') return { text: '○ reconnecting', color: 'var(--yellow)' }
  return { text: '○ connecting', color: 'var(--yellow)' }
}

export default function Header({ callsign, grid, onCallsign, onGrid, loading, lastUpdate, onRefresh, matrixLoaded, wsStatus, rec }) {
  const live = statusLabel(wsStatus)

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 10, gap: 12 }}>
        <div>
          <h1 style={{ ...mono, fontSize: 22, fontWeight: 700, color: '#eee', letterSpacing: -0.5 }}>
            DXEdge
          </h1>
          {matrixLoaded && (
            <div style={{
              ...mono, fontSize: 12, color: 'var(--teal)',
              background: '#7affb215', border: '1px solid #7affb233',
              padding: '2px 8px', borderRadius: 3, marginTop: 4,
              display: 'inline-block'
            }}>
              LoTW needs matrix active
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
          <button type="button" onClick={onRefresh} disabled={loading} style={{
            ...mono, fontSize: 13,
            background: 'var(--bg1)', border: `1px solid ${loading ? 'var(--border)' : '#7affb244'}`,
            color: loading ? 'var(--dim)' : 'var(--teal)',
            padding: '8px 14px', borderRadius: 6, cursor: loading ? 'default' : 'pointer'
          }}>
            {loading ? 'fetching...' : '↺ refresh'}
          </button>
          {lastUpdate && (
            <span style={{ ...mono, fontSize: 12, color: 'var(--dim)' }}>
              {lastUpdate.toISOString().slice(11, 16)}Z
            </span>
          )}
          <span style={{ ...mono, fontSize: 12, color: live.color }}>
            {live.text}
          </span>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ ...mono, fontSize: 12, color: 'var(--muted)' }}>Callsign</label>
          <input
            value={callsign}
            onChange={e => onCallsign(e.target.value.toUpperCase())}
            placeholder="K6WRJ"
            maxLength={10}
            aria-label="Callsign"
            style={{
              ...mono, fontSize: 16, fontWeight: 700,
              background: 'var(--bg1)', border: '1px solid var(--border)',
              color: 'var(--text)', padding: '7px 10px', borderRadius: 6,
              width: 110, outline: 'none'
            }}
          />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxWidth: 280 }}>
          <label style={{ ...mono, fontSize: 12, color: 'var(--muted)' }} htmlFor="station-grid">Station grid</label>
          <input
            id="station-grid"
            value={grid}
            onChange={e => onGrid(e.target.value.toUpperCase())}
            placeholder="CM95"
            maxLength={6}
            aria-label="Station grid"
            style={{
              ...mono, fontSize: 16, fontWeight: 700,
              background: 'var(--bg1)', border: '1px solid var(--border)',
              color: 'var(--text)', padding: '7px 10px', borderRadius: 6,
              width: 100, outline: 'none'
            }}
          />
        </div>

        {rec?.sentence && (
          <div style={{
            flex: 1, background: 'var(--bg1)', border: '1px solid var(--border)',
            borderRadius: 8, padding: '10px 14px',
            minWidth: 240
          }}>
            <div style={{ ...mono, fontSize: 12, color: 'var(--muted)', marginBottom: 4 }}>
              If you had one hour to operate
            </div>
            <div style={{ ...mono, fontSize: 18, fontWeight: 700, color: 'var(--text)', lineHeight: 1.35 }}>
              {rec.sentence}
            </div>
            {rec.next?.sentence && (
              <div style={{ ...mono, fontSize: 14, color: 'var(--muted)', marginTop: 4 }}>
                {rec.next.sentence}
              </div>
            )}
          </div>
        )}
      </div>
      <p style={{ ...mono, fontSize: 12, color: 'var(--dim)', lineHeight: 1.45, marginTop: 8, maxWidth: 520 }}>
        Station grid defaults to CM95, the ranch on the central California coast. San Diego is DM12. Saved in this browser only.
      </p>
    </div>
  )
}
