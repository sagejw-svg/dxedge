import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import SolarHistory from '../components/SolarHistory'

const ORDER = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']

function tone(condition) {
  if (condition === 'excellent') return 'var(--open-4)'
  if (condition === 'good') return 'var(--open-3)'
  if (condition === 'fair') return 'var(--open-2)'
  if (condition === 'poor') return 'var(--open-1)'
  return 'transparent'
}

function localClock() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(new Date())
  const get = (t) => parts.find(p => p.type === t)?.value || ''
  return `${get('hour')}:${get('minute')} Pacific`
}

export default function Now({ station, go }) {
  const { solar, spots, conditions, grid } = station
  const rec = conditions?.recommendation
  const [picked, setPicked] = useState(null)
  const [why, setWhy] = useState(false)
  const [history, setHistory] = useState(false)
  const [pota, setPota] = useState(null)
  const scroller = useRef(null)
  const band = picked || rec?.band
  const row = conditions?.bands?.find(b => b.band === band)
  const hour = conditions ? String(conditions.hour).padStart(2, '0') : ''

  useEffect(() => {
    api.get('/pota').then(d => setPota((d.spots || []).length)).catch(() => {})
  }, [])

  useEffect(() => {
    const parent = scroller.current
    if (!parent || !conditions) return
    const el = parent.querySelector('[data-now="1"]')
    if (!el) return
    const parentRect = parent.getBoundingClientRect()
    const elRect = el.getBoundingClientRect()
    parent.scrollLeft += (elRect.left - parentRect.left) - parent.clientWidth / 2 + elRect.width / 2
  }, [conditions])

  const z = new Date()
  const utc = `${String(z.getUTCHours()).padStart(2, '0')}:${String(z.getUTCMinutes()).padStart(2, '0')}Z`

  return (
    <div className="grid-12">
      <section className="panel hero span-8">
        <p className="kicker">Right now · {utc} · {localClock()}</p>
        <h1>{rec?.sentence || 'Reading the bands for this hour.'}</h1>
        {rec?.next?.sentence && <p className="next">{rec.next.sentence}</p>}
        {row && (
          <button type="button" className="why" onClick={() => setWhy(v => !v)}>
            {why ? 'Hide why' : 'Why?'}
          </button>
        )}
        {why && row && <p className="why-note">{row.note}. Score {Math.round(row.score * 100)}.</p>}
      </section>

      <aside className="panel solar-read span-4">
        {conditions?.storm && <p className="storm">Geomagnetic storm. K is {conditions.kp}.</p>}
        <p className="kicker">Solar {solar?.source ? `· ${solar.source}` : ''}</p>
        <div className="solar-nums">
          <div><strong>{solar?.sfi ?? '—'}</strong> <span>SFI</span></div>
          <div><strong>{solar?.k_index ?? '—'}</strong> <span>K</span></div>
          <div><strong>{solar?.a_index ?? '—'}</strong> <span>A</span></div>
        </div>
        {solar?.summary && <p>{solar.summary}</p>}
        <button type="button" className="why" onClick={() => setHistory(v => !v)}>
          {history ? 'Hide 48h history' : '48h history'}
        </button>
        {history && <SolarHistory />}
      </aside>

      <section className="span-12">
        <p className="kicker">Bands now · {hour}Z · {grid}</p>
        <div className="chips">
          {(conditions?.bands || ORDER.map(b => ({ band: b, condition: 'closed', score: 0 }))).map(b => (
            <button
              key={b.band}
              type="button"
              className={b.band === band ? 'chip on' : 'chip'}
              onClick={() => { setPicked(b.band); setWhy(true) }}
              aria-pressed={b.band === band}
            >
              {b.band}
              <span className="fill" style={{
                width: `${Math.round((b.score || 0) * 100)}%`,
                background: tone(b.condition),
              }} />
            </button>
          ))}
        </div>
      </section>

      <section className="panel span-7">
        <p className="kicker">Next 24 hours <span style={{ fontWeight: 400 }}>best path · NA EU JA VK SA AF</span></p>
        {conditions?.summary ? (
          <Outlook summary={conditions.summary} hour={conditions.hour} highlight={band} scroller={scroller} />
        ) : <p>Computing the day.</p>}
      </section>

      <section className="panel span-5">
        <p className="kicker">
          Latest spots
          <a href="/next/spots" style={{ marginLeft: 8 }} onClick={(e) => { e.preventDefault(); go('/next/spots') }}>all</a>
        </p>
        {(spots || []).slice(0, 8).map((s, i) => (
          <div className="spot-row" key={`${s.callsign}-${s.freq}-${i}`}>
            <span className="band-pill">{s.band}</span>
            <span>{s.callsign}</span>
            <span>{s.mode}</span>
            <span>{s.time_utc}</span>
          </div>
        ))}
        {!spots?.length && <p style={{ color: 'var(--muted)' }}>No spots yet.</p>}
        <p style={{ margin: '10px 0 0', fontSize: 14 }}>
          {pota != null && <span>{pota} POTA spots · </span>}
          <a href="/next/plan" onClick={(e) => { e.preventDefault(); go('/next/plan') }}>Contests</a>
        </p>
      </section>
    </div>
  )
}

function Outlook({ summary, hour, highlight, scroller }) {
  const bands = ['160m', '80m', '40m', '30m', '20m', '17m', '15m', '12m', '10m', '6m']
  return (
    <>
      <div className="hours">
        <div className="hour-names">
          <div className="hour-name" />
          {bands.map(b => <div key={b} className="hour-name" style={{ color: b === highlight ? 'var(--amber)' : undefined }}>{b}</div>)}
        </div>
        <div className="hour-scroll" ref={scroller}>
          <div className="hour-track">
            <div className="hour-head">
              {summary.map(h => (
                <div key={h.utc} data-now={h.utc === hour ? '1' : undefined} className={h.utc === hour ? 'now' : ''}>
                  {h.utc % 3 === 0 ? String(h.utc).padStart(2, '0') : ''}
                </div>
              ))}
            </div>
            {bands.map(b => (
              <div key={b} className="hour-row">
                {summary.map(h => {
                  const score = h.bands?.[b] ?? 0
                  const closed = score < 0.08
                  const condition = score >= 0.70 ? 'excellent' : score >= 0.55 ? 'good' : score >= 0.35 ? 'fair' : score >= 0.08 ? 'poor' : 'closed'
                  return (
                    <div
                      key={h.utc}
                      className={closed ? 'cell empty' : 'cell'}
                      style={{
                        background: closed ? 'transparent' : tone(condition),
                        outline: h.utc === hour && b === highlight ? '1px solid var(--amber)' : undefined,
                      }}
                    />
                  )
                })}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="legend">
        <span><i className="swatch" style={{ background: 'var(--open-4)' }} />Excellent</span>
        <span><i className="swatch" style={{ background: 'var(--open-3)' }} />Good</span>
        <span><i className="swatch" style={{ background: 'var(--open-2)' }} />Fair</span>
        <span><i className="swatch" style={{ background: 'var(--open-1)' }} />Poor</span>
        <span><i className="swatch empty" style={{ boxShadow: 'inset 0 0 0 1px var(--border)' }} />Closed</span>
      </div>
    </>
  )
}
