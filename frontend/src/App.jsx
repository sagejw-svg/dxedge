import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from './api'
import { parseADIF, buildNeedsMatrix, getNeededSpots } from './adif'
import Solar from './components/Solar'
import Bands from './components/Bands'
import Spots from './components/Spots'
import PSK from './components/PSK'
import DXWindows from './components/DXWindows'
import LoTW from './components/LoTW'
import Header from './components/Header'
import React from 'react'
import VOACAP from './components/VOACAP'
import HamClock from './components/HamClock'
import CallsignLookup from './components/CallsignLookup'
import Products from './components/Products'
import SolarHistory from './components/SolarHistory'
import GrayLine from './components/GrayLine'
import Activations from './components/Activations'
import ContestCalendar from './components/ContestCalendar'
import Alerts from './components/Alerts'
import Credits from './components/Credits'
import CustomDashboard from './components/CustomDashboard'
import Feedback from './components/Feedback'
import Support from './components/Support'
import ErrorBoundary from './components/ErrorBoundary'
import APRS from './components/APRS'
import Satellites from './components/Satellites'
import HourlySummary from './components/HourlySummary'
import Stats from './components/Stats'
import Hub from './components/Hub'
import { ClockLine } from './components/Clocks'

const TAB_GROUPS = [
  {
    label: 'Now',
    tabs: [
      { id: 'bands', label: 'Bands' },
    ],
  },
  {
    label: 'On the air',
    tabs: [
      { id: 'spots', label: 'DX Spots' },
      { id: 'psk', label: 'Live RX' },
      { id: 'pota', label: 'POTA' },
      { id: 'contests', label: 'Contests' },
    ],
  },
  {
    label: 'Plan',
    tabs: [
      { id: 'predict', label: 'Predict' },
      { id: 'grayline', label: 'Gray Line' },
      { id: 'windows', label: 'DX Windows' },
      { id: 'sats', label: 'Satellites' },
      { id: 'aprs', label: 'APRS' },
    ],
  },
  {
    label: 'Log',
    tabs: [
      { id: 'lotw', label: 'LoTW' },
      { id: 'callsign', label: 'Callsign' },
      { id: 'alerts', label: 'Alerts' },
    ],
  },
  {
    label: null,
    tabs: [
      { id: 'practice', label: 'Practice' },
      { id: 'after', label: 'After Hours' },
    ],
  },
  {
    label: 'Station',
    tabs: [
      { id: 'tools', label: 'Tools' },
      { id: 'custom', label: 'Custom' },
      { id: 'stats', label: 'Stats', admin: true },
    ],
  },
]

const KNOWN = new Set([
  'bands', 'spots', 'psk', 'pota', 'contests',
  'predict', 'grayline', 'windows', 'sats', 'aprs',
  'lotw', 'callsign', 'alerts',
  'practice', 'after',
  'tools', 'custom', 'stats',
  'products', 'feedback', 'support', 'credits',
])

const ALIASES = {
  cranecab: 'after', invaders: 'after', delve: 'after', emulators: 'after',
  otr: 'after', synth: 'after', sculpt: 'after', aether: 'after', iris: 'after',
  morse: 'practice', morseinv: 'practice', skip: 'practice',
  spotchase: 'practice', pileup: 'practice',
}

function canonicalTab(raw) {
  const id = String(raw || '').replace(/^#/, '')
  if (ALIASES[id]) return ALIASES[id]
  if (KNOWN.has(id)) return id
  return 'bands'
}

function StatusLine({ solar }) {
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick(n => n + 1), 30000)
    return () => clearInterval(t)
  }, [])
  const now = new Date()
  const hh = String(now.getUTCHours()).padStart(2, '0')
  const mm = String(now.getUTCMinutes()).padStart(2, '0')
  return (
    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--muted)', marginBottom: 12 }}>
      {hh}:{mm}Z{solar ? ` · SFI ${solar.sfi} · K ${solar.k_index}` : ''}
    </div>
  )
}

// Neighboring grids to try if primary returns 0 spots
const GRID_NEIGHBORS = {
  CM95: ['CM95', 'CM96', 'CM85', 'DM04', 'DM05', 'CM94', 'CM86'],
}
function getGridsToTry(grid) {
  const g4 = grid.slice(0, 4).toUpperCase()
  return GRID_NEIGHBORS[g4] || [g4]
}


// WebSocket hook for live spots
function useLiveSpots(onSpot, onStatus) {
  const wsRef = React.useRef(null)
  const reconnectRef = React.useRef(null)

  const connect = React.useCallback(() => {
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
    const ws = new WebSocket(`${proto}://${window.location.host}/ws/spots`)
    let alive = true

    ws.onopen = () => {
      if (!alive) return
      onStatus('live')
      if (reconnectRef.current) {
        clearTimeout(reconnectRef.current)
        reconnectRef.current = null
      }
    }

    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data)
        onSpot(msg)
      } catch {}
    }

    ws.onclose = () => {
      if (!alive) return
      onStatus('reconnecting')
      reconnectRef.current = setTimeout(connect, 5000)
    }

    ws.onerror = () => ws.close()

    const ping = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send('ping')
    }, 30000)

    wsRef.current = { ws, ping, cancel: () => { alive = false } }
  }, [onSpot, onStatus])

  React.useEffect(() => {
    connect()
    return () => {
      if (wsRef.current) {
        wsRef.current.cancel?.()
        clearInterval(wsRef.current.ping)
        wsRef.current.ws.close()
      }
      if (reconnectRef.current) clearTimeout(reconnectRef.current)
    }
  }, [connect])
}

export default function App() {
  const [tab, setTab] = useState(() => canonicalTab(window.location.hash))

  useEffect(() => {
    const sync = () => setTab(canonicalTab(window.location.hash))
    window.addEventListener('hashchange', sync)
    if (!window.location.hash) history.replaceState(null, '', '#bands')
    return () => window.removeEventListener('hashchange', sync)
  }, [])

  function selectTab(id) {
    const next = canonicalTab(id)
    if (window.location.hash.replace('#', '') !== next) window.location.hash = next
    else setTab(next)
  }

  // The Stats tab is James's, not a site feature, so it is hidden unless this
  // browser has been let in with ?stats=1 (and ?stats=0 puts it away again).
  // Nothing is protected by this: /api/stats/summary returns aggregate counts
  // only, so the flag is about keeping the nav clean, not about secrecy.
  const [showStats, setShowStats] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('stats')
      if (q === '1') localStorage.setItem('dxedge_show_stats', '1')
      if (q === '0') localStorage.removeItem('dxedge_show_stats')
      return localStorage.getItem('dxedge_show_stats') === '1'
    } catch (e) { return false }
  })

  // Report tab opens. Wrapped because instrumentation must never be able to
  // take the dashboard down with it.
  useEffect(() => {
    try { window.dxstat?.tab(tab) } catch (e) {}
  }, [tab])
  const [solar, setSolar] = useState(null)
  const [spots, setSpots] = useState([])
  const [pskSpots, setPskSpots] = useState([])
  const [pskGridsUsed, setPskGridsUsed] = useState([])
  const [loading, setLoading] = useState(false)
  const [lastUpdate, setLastUpdate] = useState(null)
  const [error, setError] = useState(null)
  const [grid, setGrid] = useState(() => localStorage.getItem('dxedge_grid') || 'CM95')
  const [callsign, setCallsign] = useState(() => localStorage.getItem('dxedge_call') || 'K6WRJ')
  const [matrix, setMatrix] = useState(null)
  const [conditions, setConditions] = useState(null)
  const [wsStatus, setWsStatus] = useState('connecting') // connecting|live|reconnecting
  const intervalRef = useRef(null)

  const savePrefs = useCallback((call, gr) => {
    localStorage.setItem('dxedge_call', call)
    localStorage.setItem('dxedge_grid', gr)
  }, [])

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    setError(null)
    try {
      // Single dashboard call replaces solar + spots + recommendation
      const dash = await api.dashboard(grid)
      if (dash.solar) setSolar(dash.solar)
      if (dash.spots?.length > 0) setSpots(prev => (prev.length === 0 ? dash.spots : prev))
      if (dash.conditions) setConditions(dash.conditions)
      setLastUpdate(new Date())
    } catch (e) {
      try {
        const solarData = await api.solar()
        setSolar(solarData)
        const cond = await api.conditions(grid)
        setConditions(cond)
        setLastUpdate(new Date())
      } catch (e2) {
        setError('Solar data unavailable - retrying...')
        setTimeout(() => fetchData(true), 10000)
      }
    } finally {
      setLoading(false)
    }
  }, [grid])

  // WebSocket live spot feed
  const handleWsMessage = useCallback((msg) => {
    if (msg.type === 'init') {
      setSpots(msg.data || [])
    } else if (msg.type === 'spot') {
      setSpots(prev => {
        // Deduplicate: remove same callsign+band
        const filtered = prev.filter(
          s => !(s.callsign === msg.data.callsign && s.band === msg.data.band)
        )
        return [msg.data, ...filtered].slice(0, 500)
      })
    }
  }, [])

  useLiveSpots(handleWsMessage, setWsStatus)

  const fetchPSK = useCallback(async () => {
    const gridsToTry = getGridsToTry(grid)

    // Fetch all grids in parallel
    const results = await Promise.allSettled(
      gridsToTry.map(g => api.psk(g).then(d => ({ grid: g, spots: d.spots || [] })))
    )

    let allSpots = []
    let gridsWithSpots = []
    for (const r of results) {
      if (r.status === 'fulfilled' && r.value.spots.length > 0) {
        allSpots = [...allSpots, ...r.value.spots]
        gridsWithSpots.push(r.value.grid)
      }
    }

    // Deduplicate by callsign+band keeping best SNR
    const seen = {}
    for (const s of allSpots) {
      const key = `${s.callsign}-${s.band}`
      if (!seen[key] || s.snr > seen[key].snr) seen[key] = s
    }
    setPskSpots(Object.values(seen).sort((a, b) => b.snr - a.snr))
    setPskGridsUsed(gridsWithSpots)
  }, [grid])

  useEffect(() => { fetchData() }, [fetchData])
  useEffect(() => {
    intervalRef.current = setInterval(() => fetchData(true), 120000)
    return () => clearInterval(intervalRef.current)
  }, [fetchData])
  useEffect(() => { if (tab === 'psk') fetchPSK() }, [tab, fetchPSK])

  // Auto-refresh PSK when grid changes
  useEffect(() => {
    if (tab === 'psk') fetchPSK()
  }, [grid])

  const handleLoTWSuccess = useCallback((adif) => {
    const qsos = parseADIF(adif)
    const m = buildNeedsMatrix(qsos)
    setMatrix(m)
  }, [])

  const displayedSpots = matrix ? getNeededSpots(spots, matrix) : spots

  const footLink = {
    fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)',
    background: 'transparent', border: 'none', padding: '4px 8px', cursor: 'pointer',
  }

  return (
    <div className="shell">

      <ErrorBoundary>
        <Header
          callsign={callsign} grid={grid}
          onCallsign={(v) => { setCallsign(v); savePrefs(v, grid) }}
          onGrid={(v) => { setGrid(v); savePrefs(callsign, v) }}
          loading={loading} lastUpdate={lastUpdate} rec={conditions?.recommendation} wsStatus={wsStatus}
          onRefresh={() => fetchData()} matrixLoaded={!!matrix}
        />
      </ErrorBoundary>

      {error && (
        <div style={{ background: '#ff6b6b11', border: '1px solid #ff6b6b33', borderRadius: 8, padding: 14, marginBottom: 16 }}>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--red)' }}>{error}</span>
        </div>
      )}

      {!solar && !loading && (
        <div style={{ textAlign: 'center', padding: '60px 0' }}>
          <button type="button" onClick={() => fetchData()} style={{
            fontFamily: 'var(--font-mono)', fontSize: 14,
            background: 'var(--bg1)', border: '1px solid #7affb244',
            color: 'var(--teal)', padding: '14px 32px', borderRadius: 8
          }}>↺ load propagation data</button>
        </div>
      )}

      {solar && (
        <>
          <nav className="tabbar-wrap" aria-label="Sections">
            <div className="tabbar">
              {TAB_GROUPS.map(group => (
                <div key={group.label || 'hubs'} className="tabgroup">
                  <span className="tabgroup-label">{group.label || '\u00a0'}</span>
                  <div className="tabgroup-tabs">
                    {group.tabs.filter(t => !t.admin || showStats).map(t => (
                      <button
                        key={t.id}
                        type="button"
                        className={tab === t.id ? 'tab active' : 'tab'}
                        aria-current={tab === t.id ? 'page' : undefined}
                        onClick={() => selectTab(t.id)}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </nav>

          {tab !== 'bands' && <StatusLine solar={solar} />}

          {tab === 'bands' && <>
            <ClockLine />
            <Solar data={solar} />
            {conditions?.storm && (
              <div style={{
                fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--red)',
                border: '1px solid #ff6b6b55', borderRadius: 8, padding: '10px 12px', marginBottom: 12,
              }}>
                Geomagnetic storm. K is {conditions.kp}. HF paths are degraded.
              </div>
            )}
            {conditions
              ? <Bands report={conditions} />
              : <div style={{ fontFamily: 'var(--font-mono)', fontSize: 14, color: 'var(--muted)' }}>Reading this hour's bands…</div>}
            <SolarHistory />
            <HourlySummary grid={grid} report={conditions} />
          </>}
          {tab === 'spots'   && <Spots spots={displayedSpots} needsMatrix={matrix} />}
          {tab === 'psk'     && <PSK spots={pskSpots} grid={grid} gridsUsed={pskGridsUsed} onRefresh={fetchPSK} conditions={conditions?.bands} />}
          {tab === 'predict' && <VOACAP grid={grid} />}
          {tab === 'grayline' && <GrayLine grid={grid} />}
          {tab === 'pota'     && <Activations />}
          {tab === 'contests' && <ContestCalendar />}
          {tab === 'sats'     && <Satellites grid={grid} />}
          {tab === 'aprs'     && <APRS grid={grid} callsign={callsign} />}
          {tab === 'alerts'   && <Alerts callsign={callsign} />}
          {tab === 'custom'   && <CustomDashboard grid={grid} callsign={callsign} solar={solar} spots={displayedSpots} pskSpots={pskSpots} matrix={matrix} report={conditions} />}
          {tab === 'feedback' && <Feedback />}
          {tab === 'support'  && <Support />}
          {tab === 'credits'  && <Credits />}
          {tab === 'stats'    && <Stats />}
          {tab === 'windows' && <DXWindows grid={grid} />}
          {tab === 'lotw'    && <LoTW callsign={callsign} onSuccess={handleLoTWSuccess} matrixLoaded={!!matrix} />}
          {tab === 'practice' && <Hub kind="practice" />}
          {tab === 'after' && <Hub kind="after" />}
          {tab === 'tools'   && <HamClock />}
          {tab === 'callsign' && <CallsignLookup callsign={callsign} />}
          {tab === 'products' && <Products />}
        </>
      )}

      <footer style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          {[
            ['pskreporter', 'https://pskreporter.info'],
            ['hamqsl',      'https://hamqsl.com/solar.html'],
            ['voacap',      'https://voacap.com/hf/'],
            ['ng3k dxped',  'https://ng3k.com/misc/adxo.html'],
            ['reversebeacon','https://www.reversebeacon.net'],
          ].map(([l, u]) => (
            <a key={l} href={u} target="_blank" rel="noreferrer" style={{
              fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)',
              border: '1px solid var(--border)', padding: '6px 12px', borderRadius: 5
            }}>{l} ↗</a>
          ))}
        </div>
        <div style={{ marginTop: 12, display: 'flex', gap: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button type="button" style={footLink} onClick={() => selectTab('products')}>Gear</button>
          <button type="button" style={footLink} onClick={() => selectTab('feedback')}>Feedback</button>
          <button type="button" style={footLink} onClick={() => selectTab('support')}>Support</button>
          <button type="button" style={footLink} onClick={() => selectTab('credits')}>Credits</button>
        </div>
        <div style={{ marginTop: 12, textAlign: 'center' }}>
          <a href="https://ko-fi.com/oldtimeradio" target="_blank" rel="noreferrer"
            title="Helps cover hosting and development. Tips aren't tax deductible."
            style={{ fontFamily: 'var(--font-mono)', fontSize: 13, color: 'var(--muted)', textDecoration: 'none' }}>
            Tip jar: helps cover hosting and development ↗
          </a>
        </div>
      </footer>
    </div>
  )
}
