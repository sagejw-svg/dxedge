import { useEffect, useState } from 'react'
import { api } from '../api'
import Hub from '../components/Hub'
import VOACAP from '../components/VOACAP'
import GrayLine from '../components/GrayLine'
import DXWindows from '../components/DXWindows'
import ContestCalendar from '../components/ContestCalendar'
import Satellites from '../components/Satellites'
import LoTW from '../components/LoTW'
import CallsignLookup from '../components/CallsignLookup'
import Alerts from '../components/Alerts'
import PSK from '../components/PSK'
import Activations from '../components/Activations'
import ErrorBoundary from '../components/ErrorBoundary'

function Tabs({ items, value, onChange }) {
  return (
    <div className="section-tabs" role="tablist">
      {items.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>
          {label}
        </button>
      ))}
    </div>
  )
}

export function SpotsPage({ station }) {
  const { spots, grid, conditions } = station
  const [source, setSource] = useState('cluster')
  const [band, setBand] = useState('')
  const [psk, setPsk] = useState([])
  useEffect(() => {
    if (source !== 'rx') return
    api.psk(grid).then(d => setPsk(d.spots || [])).catch(() => setPsk([]))
  }, [source, grid])

  const rows = (source === 'cluster' ? spots : psk).filter(s => !band || s.band === band)
  return (
    <div>
      <p className="kicker">Spots</p>
      <h1 style={{ fontSize: 28, fontWeight: 600, margin: '0 0 8px' }}>What is on the air from {grid}.</h1>
      <Tabs
        value={source}
        onChange={setSource}
        items={[['cluster', 'DX cluster'], ['rx', 'Live RX'], ['pota', 'POTA'], ['alerts', 'Watch this']]}
      />
      {source === 'cluster' && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button type="button" className={band === '' ? 'chip on' : 'chip'} onClick={() => setBand('')}>All</button>
          {(conditions?.band_order || []).map(b => (
            <button key={b} type="button" className={band === b ? 'chip on' : 'chip'} onClick={() => setBand(b)}>{b}</button>
          ))}
        </div>
      )}
      {source === 'pota' && <ErrorBoundary label="POTA"><Activations /></ErrorBoundary>}
      {source === 'alerts' && <ErrorBoundary label="Alerts"><Alerts callsign={station.callsign} /></ErrorBoundary>}
      {source === 'rx' && <ErrorBoundary label="Live RX"><PSK spots={psk} grid={grid} gridsUsed={[grid.slice(0, 4)]} onRefresh={() => api.psk(grid).then(d => setPsk(d.spots || []))} conditions={conditions?.bands} /></ErrorBoundary>}
      {source === 'cluster' && (
        <div className="panel">
          {rows.slice(0, 80).map((s, i) => (
            <div className="spot-row" key={`${s.callsign}-${s.freq}-${i}`}>
              <span className="band-pill">{s.band}</span>
              <span>{s.callsign}</span>
              <span>{s.freq} {s.mode}</span>
              <span>{s.time_utc}</span>
            </div>
          ))}
          {!rows.length && <p>No spots for this filter.</p>}
        </div>
      )}
    </div>
  )
}

export function PlanPage({ station }) {
  const [tab, setTab] = useState('predict')
  const { grid } = station
  return (
    <div>
      <p className="kicker">Plan</p>
      <h1 style={{ fontSize: 28, fontWeight: 600, margin: '0 0 8px' }}>Where the bands go from here.</h1>
      <Tabs
        value={tab}
        onChange={setTab}
        items={[['predict', 'Predict'], ['grayline', 'Gray line'], ['windows', 'DX windows'], ['contests', 'Contests'], ['sats', 'Satellites']]}
      />
      <ErrorBoundary label={tab}>
        {tab === 'predict' && <VOACAP grid={grid} />}
        {tab === 'grayline' && <GrayLine grid={grid} />}
        {tab === 'windows' && <DXWindows grid={grid} />}
        {tab === 'contests' && <ContestCalendar />}
        {tab === 'sats' && <Satellites grid={grid} />}
      </ErrorBoundary>
    </div>
  )
}

export function LogPage({ station }) {
  const [tab, setTab] = useState('call')
  return (
    <div>
      <p className="kicker">Log</p>
      <h1 style={{ fontSize: 28, fontWeight: 600, margin: '0 0 8px' }}>Look up a station, or open the log.</h1>
      <Tabs value={tab} onChange={setTab} items={[['call', 'Callsign'], ['lotw', 'LoTW']]} />
      <ErrorBoundary label={tab}>
        {tab === 'call' && <CallsignLookup callsign={station.callsign} />}
        {tab === 'lotw' && <LoTW callsign={station.callsign} onSuccess={() => {}} matrixLoaded={false} />}
      </ErrorBoundary>
    </div>
  )
}

export function PracticePage() {
  return (
    <div>
      <p className="kicker">Practice</p>
      <Hub kind="practice" />
    </div>
  )
}

export function AfterPage() {
  return (
    <div>
      <p className="kicker">After Hours</p>
      <Hub kind="after" />
    </div>
  )
}
