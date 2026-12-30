const mono = { fontFamily: 'var(--font-mono)' }

const PRACTICE = [
  { href: '/morse/', title: 'Morse', blurb: 'Koch trainer, copy practice, and a straight key in the browser.' },
  { href: '/pileup/', title: 'Pileup', blurb: 'A contest pileup you can work from the keyboard.' },
  { href: '/morse-invaders/', title: 'Morse Invaders', blurb: 'Copy the character before it lands.' },
  { href: '/spot-chaser/', title: 'Spot Chaser', blurb: 'Chase the spot. The path model is the one the dashboard uses.' },
  { href: '/skip/', title: 'Skip', blurb: 'A propagation game on the same band model.' },
]

const AFTER = [
  { href: '/synth/', title: 'Filament', blurb: 'The tube synthesizer rack, plus the rest of the instruments.' },
  { href: '/synth/hand-sculpt/', title: 'Sculpt', blurb: 'Hand-tracked orbs. The camera picture stays in the browser.' },
  { href: '/synth/hand-aether/', title: 'Aether', blurb: 'A hand theremin.' },
  { href: '/synth/iris/', title: 'Iris', blurb: 'A camera synth.' },
  { href: '/otr/', title: 'Old Time Radio', blurb: 'Archive.org shows from the 1930s, 40s and 50s. Nothing is hosted here.' },
  { href: '/emulators/', title: 'Emulators', blurb: 'Browsers running old computers, calculators, and circuit sims.' },
  { href: '/crane-cab/', title: 'Crane Cab', blurb: 'A tower crane, for fun. Not operator training.' },
  { href: '/invaders/', title: 'Invaders', blurb: 'A small arcade game.' },
  { href: '/delve/', title: 'Delve', blurb: 'A first-person grid dungeon.' },
  { href: '/tenth-orbit/', title: 'The Tenth Orbit', blurb: 'A time travel roguelike on a falling space station.' },
  { href: '/bulkhead/', title: 'Bulkhead', blurb: 'A first-person roguelike on the same station, written in Blood.' },
  { href: '/crawl/', title: 'Hearthvault', blurb: 'Opens the page already published on this site.' },
  { href: '/planet/', title: 'Telluria', blurb: 'Opens the page already published on this site.' },
  { href: '/salvage/', title: 'Deadweight', blurb: 'Opens the page already published on this site.' },
  { href: '/forever-zoom/', title: 'Forever Zoom', blurb: 'Opens the page already published on this site.' },
  { href: '/dm/', title: 'Dungeon Master', blurb: 'Opens the page already published on this site.' },
  { href: '/eob/', title: 'Eye of the Beholder', blurb: 'Opens the page already published on this site.' },
  { href: '/eob2/', title: 'Darkmoon', blurb: 'Opens the page already published on this site.' },
]

function Card({ href, title, blurb }) {
  return (
    <a href={href} style={{
      display: 'block', textDecoration: 'none',
      background: 'var(--bg1)', border: '1px solid var(--border)',
      borderRadius: 10, padding: '14px 16px',
    }}>
      <div style={{ ...mono, fontSize: 16, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>{title}</div>
      <div style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5 }}>{blurb}</div>
      <div style={{ ...mono, fontSize: 12, color: 'var(--teal)', marginTop: 8 }}>{href}</div>
    </a>
  )
}

export default function Hub({ kind }) {
  const practice = kind === 'practice'
  const items = practice ? PRACTICE : AFTER
  return (
    <div>
      <h2 style={{ ...mono, fontSize: 18, fontWeight: 700, color: 'var(--text)', marginBottom: 6 }}>
        {practice ? 'Practice' : 'After Hours'}
      </h2>
      <p style={{ fontSize: 14, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 14, maxWidth: 640 }}>
        {practice
          ? 'These open on their own pages, without the dashboard stacked above them.'
          : 'Radio, synths, and games. Each one opens on its own page.'}
      </p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 10 }}>
        {items.map(item => <Card key={item.href} {...item} />)}
      </div>
    </div>
  )
}
