import { useEffect, useState } from 'react'
import { routeOf } from './useStation'

const LINKS = [
  ['/next', 'Now', 'now'],
  ['/next/spots', 'Spots', 'spots'],
  ['/next/plan', 'Plan', 'plan'],
  ['/next/log', 'Log', 'log'],
  ['/next/practice', 'Practice', 'practice'],
]

function NavLink({ href, children, current, go }) {
  return (
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
        e.preventDefault()
        go(href)
      }}
    >{children}</a>
  )
}

function pad(n) { return String(n).padStart(2, '0') }

export default function Shell({ station, children }) {
  const { callsign, setCallsign, grid, setGrid, theme, setTheme, light, path, go, wsStatus } = station
  const route = routeOf(path)
  const [sheet, setSheet] = useState(false)
  const [more, setMore] = useState(false)
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { setSheet(false); setMore(false) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const z = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}Z`
  const live = wsStatus === 'live'

  return (
    <div className={light ? 'dial light' : 'dial'}>
      <header className="topbar">
        <a className="word" href="/next" onClick={(e) => { e.preventDefault(); go('/next') }}>DXEdge</a>
        <nav className="nav-links" aria-label="Primary">
          {LINKS.map(([href, label, id]) => (
            <NavLink key={id} href={href} current={route === id} go={go}>{label}</NavLink>
          ))}
          <NavLink href="/next/after-hours" current={route === 'after'} go={go}>After Hours ↗</NavLink>
        </nav>
        <div className="top-spacer" />
        <div className="top-meta">
          <span className={live ? 'live-dot' : 'live-dot wait'}>{live ? '●' : '○'}</span>
          <span>{z}</span>
          <span>{callsign || 'call'}</span>
        </div>
        <button type="button" className="icon-btn" aria-label="Station settings" onClick={() => setSheet(true)}>⚙</button>
      </header>

      <main className="page">{children}</main>

      <nav className="bottom" aria-label="Primary">
        {LINKS.slice(0, 4).map(([href, label, id]) => (
          <NavLink key={id} href={href} current={route === id} go={(to) => { setMore(false); go(to) }}>{label}</NavLink>
        ))}
        <button type="button" onClick={() => setMore(v => !v)} aria-expanded={more}>More</button>
      </nav>
      {more && (
        <div className="more-sheet">
          <NavLink href="/next/practice" current={route === 'practice'} go={(to) => { setMore(false); go(to) }}>Practice</NavLink>
          <NavLink href="/next/after-hours" current={route === 'after'} go={(to) => { setMore(false); go(to) }}>After Hours</NavLink>
          <button type="button" onClick={() => { setMore(false); setSheet(true) }} style={{ textAlign: 'left', padding: '6px 10px', fontSize: 15, color: 'var(--amber)' }}>Station</button>
        </div>
      )}

      {sheet && (
        <>
          <div className="sheet-back" onClick={() => setSheet(false)} />
          <aside className="sheet" role="dialog" aria-label="Station">
            <h2>Station</h2>
            <div className="field">
              <label htmlFor="dial-call">Callsign</label>
              <input id="dial-call" value={callsign} maxLength={10}
                onChange={e => setCallsign(e.target.value.toUpperCase())} />
            </div>
            <div className="field">
              <label htmlFor="dial-grid">Grid</label>
              <input id="dial-grid" value={grid} maxLength={6}
                onChange={e => setGrid(e.target.value.toUpperCase())} />
              <p>Defaults to CM95, the ranch on the central California coast. San Diego is DM12. Saved in this browser, shared with the current site.</p>
            </div>
            <div className="field">
              <label>Theme</label>
              <div className="choice">
                {[['auto', 'Auto'], ['night', 'Night'], ['day', 'Day']].map(([id, label]) => (
                  <button key={id} type="button" className={theme === id ? 'on' : ''} onClick={() => setTheme(id)}>{label}</button>
                ))}
              </div>
            </div>
            <div className="field">
              <label>Also on DXEdge</label>
              <div className="sheet-links">
                <a href="/#tools">Tools and links</a>
                <a href="/#products">Gear</a>
                <a href="/#feedback">Feedback</a>
                <a href="/#support">Support</a>
                <a href="/#credits">Credits</a>
                <a href="/">Current site</a>
              </div>
            </div>
            <button type="button" className="why" onClick={() => setSheet(false)}>Close</button>
          </aside>
        </>
      )}
    </div>
  )
}
