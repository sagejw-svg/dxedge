import { useCallback, useEffect, useState } from 'react'
import { api } from '../api'

function useLiveSpots(onSpot, onStatus) {
  useEffect(() => {
    let alive = true
    let ws
    let ping
    let retry
    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws'
      ws = new WebSocket(`${proto}://${window.location.host}/ws/spots`)
      ws.onopen = () => { if (alive) onStatus('live') }
      ws.onmessage = (e) => {
        try { onSpot(JSON.parse(e.data)) } catch { /* ignore a bad frame */ }
      }
      ws.onclose = () => {
        if (!alive) return
        onStatus('reconnecting')
        retry = setTimeout(connect, 5000)
      }
      ws.onerror = () => ws.close()
      ping = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) ws.send('ping')
      }, 30000)
    }
    connect()
    return () => {
      alive = false
      clearInterval(ping)
      clearTimeout(retry)
      ws?.close()
    }
  }, [onSpot, onStatus])
}

export function useStation() {
  const [callsign, setCallsign] = useState(() => localStorage.getItem('dxedge_call') || 'K6WRJ')
  const [grid, setGrid] = useState(() => localStorage.getItem('dxedge_grid') || 'CM95')
  const [theme, setTheme] = useState(() => localStorage.getItem('dxedge_dial_theme') || 'auto')
  const [systemLight, setSystemLight] = useState(() =>
    window.matchMedia('(prefers-color-scheme: light)').matches)
  const [solar, setSolar] = useState(null)
  const [spots, setSpots] = useState([])
  const [conditions, setConditions] = useState(null)
  const [wsStatus, setWsStatus] = useState('connecting')
  const [path, setPath] = useState(window.location.pathname)

  useEffect(() => {
    localStorage.setItem('dxedge_call', callsign)
  }, [callsign])
  useEffect(() => {
    localStorage.setItem('dxedge_grid', grid)
  }, [grid])
  useEffect(() => {
    localStorage.setItem('dxedge_dial_theme', theme)
  }, [theme])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const on = () => setSystemLight(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const light = theme === 'day' || (theme === 'auto' && systemLight)

  const load = useCallback(async () => {
    const dash = await api.dashboard(grid)
    if (dash.solar) setSolar(dash.solar)
    if (dash.conditions) setConditions(dash.conditions)
    if (dash.spots?.length) setSpots(prev => (prev.length ? prev : dash.spots))
  }, [grid])

  useEffect(() => { load().catch(() => {}) }, [load])

  const onSpot = useCallback((msg) => {
    if (msg.type === 'init') setSpots(msg.data || [])
    else if (msg.type === 'spot') {
      setSpots(prev => {
        const filtered = prev.filter(s => !(s.callsign === msg.data.callsign && s.band === msg.data.band))
        return [msg.data, ...filtered].slice(0, 500)
      })
    }
  }, [])
  useLiveSpots(onSpot, setWsStatus)

  useEffect(() => {
    const sync = () => setPath(window.location.pathname)
    window.addEventListener('popstate', sync)
    return () => window.removeEventListener('popstate', sync)
  }, [])

  function go(to) {
    if (window.location.pathname !== to) history.pushState(null, '', to)
    setPath(to)
  }

  return {
    callsign, setCallsign, grid, setGrid, theme, setTheme, light,
    solar, spots, conditions, wsStatus, path, go, reload: load,
  }
}

export function routeOf(pathname) {
  const p = (pathname || '').replace(/\/$/, '')
  if (p === '/next/spots') return 'spots'
  if (p === '/next/plan') return 'plan'
  if (p === '/next/log') return 'log'
  if (p === '/next/practice') return 'practice'
  if (p === '/next/after-hours') return 'after'
  return 'now'
}
