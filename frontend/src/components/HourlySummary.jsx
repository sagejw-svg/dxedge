import { useState, useEffect, useRef, memo } from 'react'
import { api } from '../api'
import { scoreColor, scoreInk, conditionFor } from '../bandScale'

const FALLBACK_BANDS = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']

const HourlySummary = memo(function HourlySummary({ grid, report }) {
  const [fetched, setFetched] = useState(null)
  const [loading, setLoading] = useState(false)
  const [hovered, setHovered] = useState(null)
  const scroller = useRef(null)

  useEffect(() => {
    if (report) return
    setLoading(true)
    api.summary(grid)
      .then(d => { setFetched(d); setLoading(false) })
      .catch(() => setLoading(false))
  }, [grid, report])

  const data = report || fetched
  const currentUtc = data?.hour ?? new Date().getUTCHours()

  useEffect(() => {
    const parent = scroller.current
    if (!parent || !data) return
    const el = parent.querySelector('[data-now="1"]')
    if (!el) return
    const parentRect = parent.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    parent.scrollLeft += (elRect.left - parentRect.left) - parent.clientWidth / 2 + elRect.width / 2
  }, [data, currentUtc])

  if (loading && !data) return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginTop: 14 }}>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>24-hour outlook</div>
      <div style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--dim)', marginTop: 8 }}>computing...</div>
    </div>
  )

  if (!data?.summary) return null

  const bands = data.band_order || FALLBACK_BANDS
  const hovH = hovered ? data.summary[hovered.utc] : null
  const current = data.summary[currentUtc]
  const nowWord = current ? conditionFor(current.score) : ''
  const nowText = current && current.score >= 0.08
    ? `now: ${current.best_band || ''} ${nowWord}`.trim()
    : 'now: closed'

  return (
    <div style={{ background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 10, padding: '14px 16px', marginTop: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)' }}>
            24-hour outlook
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--dim)', marginLeft: 10 }}>
            best path · NA EU JA VK SA AF
          </span>
        </div>
        {current && (
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: scoreInk(current.score), fontWeight: 700 }}>
            {nowText}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'flex-start' }}>
        <div style={{ flex: '0 0 40px' }}>
          <div style={{ height: 20, marginBottom: 4 }} />
          {bands.map(band => (
            <div key={band} style={{
              height: 18, marginBottom: 2,
              fontFamily: 'var(--font-mono)', fontSize: 12, fontWeight: 700,
              color: 'var(--muted)', lineHeight: '18px',
            }}>{band}</div>
          ))}
        </div>
        <div ref={scroller} style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch', flex: 1, minWidth: 0 }}>
          <div style={{ minWidth: 560 }}>
            <div style={{ display: 'flex', height: 20, marginBottom: 4 }}>
              {data.summary.map(h => (
                <div key={h.utc} data-now={h.utc === currentUtc ? '1' : undefined} style={{
                  flex: 1, textAlign: 'center',
                  fontFamily: 'var(--font-mono)', fontSize: 12,
                  color: h.utc === currentUtc ? 'var(--teal)' : 'var(--dim)',
                  fontWeight: h.utc === currentUtc ? 700 : 400,
                  borderBottom: h.utc === currentUtc ? '2px solid var(--teal)' : '2px solid transparent',
                }}>
                  {h.utc % 3 === 0 ? String(h.utc).padStart(2, '0') : ''}
                </div>
              ))}
            </div>

            {bands.map(band => (
              <div key={band} style={{ display: 'flex', alignItems: 'center', marginBottom: 2 }}>
                {data.summary.map(h => {
                  const score = h.bands?.[band] ?? 0
                  const isCurrent = h.utc === currentUtc
                  const isHov = hovered?.utc === h.utc && hovered?.band === band
                  return (
                    <div key={h.utc}
                      onMouseEnter={() => setHovered({ utc: h.utc, band })}
                      onMouseLeave={() => setHovered(null)}
                      style={{
                        flex: 1, height: 18,
                        background: scoreColor(score),
                        opacity: isHov ? 1 : 0.9,
                        outline: isCurrent ? '1px solid rgba(122,255,178,0.8)' : 'none',
                        cursor: 'default',
                      }}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {hovered && hovH && (
        <div style={{ marginTop: 10, padding: '8px 12px', background: 'var(--bg2)', borderRadius: 6, border: '1px solid var(--border)', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>
            {String(hovered.utc).padStart(2, '0')}:00Z
          </span>
          {hovered.band && (
            <>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--text)' }}>{hovered.band}</span>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: scoreInk(hovH.bands?.[hovered.band] ?? 0), fontWeight: 700 }}>
                {conditionFor(hovH.bands?.[hovered.band] ?? 0)}
              </span>
            </>
          )}
          {hovered.utc === currentUtc && (
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--teal)' }}>now</span>
          )}
        </div>
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 12, flexWrap: 'wrap' }}>
        {[
          { color: '#00ff9d', label: 'Excellent' },
          { color: '#7affb2', label: 'Good' },
          { color: '#e0b030', label: 'Fair' },
          { color: '#9a9488', label: 'Poor' },
          { color: '#1c1c1c', label: 'Closed' },
        ].map(l => (
          <div key={l.label} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div style={{ width: 12, height: 12, background: l.color, borderRadius: 2, border: '1px solid #333' }} />
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--muted)' }}>{l.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
})

export default HourlySummary
