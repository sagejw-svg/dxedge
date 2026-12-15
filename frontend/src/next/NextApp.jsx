import { useEffect } from 'react'
import { useStation, routeOf } from './useStation'
import Shell from './Shell'
import Now from './Now'
import { SpotsPage, PlanPage, LogPage, PracticePage, AfterPage } from './Sections'
import './dial.css'

export default function NextApp() {
  const station = useStation()

  useEffect(() => {
    const id = 'dial-fonts'
    if (!document.getElementById(id)) {
      const link = document.createElement('link')
      link.id = id
      link.rel = 'stylesheet'
      link.href = 'https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap'
      document.head.appendChild(link)
    }
    const prev = document.body.style.background
    document.body.style.background = station.light ? '#F4EFE6' : '#16130F'
    document.title = 'DXEdge'
    return () => { document.body.style.background = prev }
  }, [station.light])

  const route = routeOf(station.path)
  let page = <Now station={station} go={station.go} />
  if (route === 'spots') page = <SpotsPage station={station} />
  else if (route === 'plan') page = <PlanPage station={station} />
  else if (route === 'log') page = <LogPage station={station} />
  else if (route === 'practice') page = <PracticePage />
  else if (route === 'after') page = <AfterPage />

  return <Shell station={station}>{page}</Shell>
}
