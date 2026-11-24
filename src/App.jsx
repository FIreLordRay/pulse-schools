import { useEffect, useMemo, useState } from 'react'
import { School, House, Building2, ArrowLeft, ExternalLink, MapPin } from 'lucide-react'
import { MEASURES, TEST_IN, score } from './score.js'

const PULSE = 'https://firelordray.github.io/city-scorecard/'
const RENT = 'https://firelordray.github.io/pulse-rent/'
const BOX = '-87.94,42.03,-87.52,41.64'   // Chicago's bounding box, as in Pulse Rent
const pct = (x) => `${Math.round(x * 100)}%`
const BAND = { above: 'Beats the odds', expected: 'About as expected', below: 'Below expected' }
const PAGE = 40

const fmt = (key, v) => (key === 'sat' ? Math.round(v).toString() : `${v.toFixed(1)}%`)
const gapText = (key, g) => `${g >= 0 ? '+' : '−'}${key === 'sat' ? Math.round(Math.abs(g)) + ' points' : Math.abs(g).toFixed(1) + ' pts'}`
// Date-only strings parse as UTC midnight, which shows as the day before in Chicago; read them at local noon.
const day = (d) => new Date(d.length === 10 ? `${d}T12:00` : d).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

// Address -> lat/lng with OpenStreetMap, same search Pulse Rent uses. Kept in memory only.
async function locate(text) {
  const params = new URLSearchParams({ q: `${text}, Chicago, IL`, format: 'jsonv2', limit: 1, viewbox: BOX, bounded: 1 })
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: AbortSignal.timeout(15_000) })
  if (!res.ok) throw new Error(`address search failed (HTTP ${res.status})`)
  const [hit] = await res.json()
  return hit && { lat: +hit.lat, lng: +hit.lon }
}
// Miles, flat-earth approximation: fine across one city.
const miles = (a, b) => Math.hypot((a.lat - b.lat) * 69, (a.lng - b.lng) * 51.5)

const useHash = () => {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => { setHash(location.hash); window.scrollTo(0, 0) }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const hash = useHash()
  useEffect(() => {
    fetch('./snapshot.json').then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))).then(setData, setError)
  }, [])
  const scored = useMemo(() => data && Object.fromEntries(Object.keys(MEASURES).map((k) => [k, score(data.schools, k)])), [data])
  const id = hash.match(/^#\/school\/(\w+)/)?.[1]
  const school = id && data?.schools.find((s) => s.id === id)

  return (
    <div className="shell">
      <aside className="sidebar">
        <p className="brand"><a href="#/">Pulse Schools</a></p>
        <nav aria-label="Views">
          <a href="#/" aria-current="page"><School size={18} aria-hidden="true" />Schools</a>
          <a href={PULSE}><House size={18} aria-hidden="true" />Pulse: neighborhoods</a>
          <a href={RENT}><Building2 size={18} aria-hidden="true" />Pulse Rent: buildings</a>
        </nav>
        <p className="muted small">Data: Chicago Public Schools and the City of Chicago. Part of the <a href={PULSE}>Pulse</a> suite.</p>
      </aside>
      <div className="content">
        <main className="panel">
          {error && <p className="error" role="alert">The school data didn't load ({error.message}). Reload the page to try again.</p>}
          {!data && !error && <p className="muted" role="status">Loading schools…</p>}
          {data && (school
            ? <SchoolPage s={school} scored={scored} areas={data.areas} />
            : <List scored={scored} areas={data.areas} total={data.schools.length} />)}
          {id && data && !school && <p className="error" role="alert">No school with that ID. <a href="#/">Back to the list</a></p>}
          {data && <Method data={data} scored={scored} />}
        </main>
      </div>
    </div>
  )
}

function List({ scored, areas, total }) {
  const [key, setKey] = useState('att')
  const [q, setQ] = useState('')
  const [band, setBand] = useState('all')
  const [testIn, setTestIn] = useState(false)
  const [near, setNear] = useState(null)   // { lat, lng } of a looked-up address
  const [addr, setAddr] = useState('')
  const [look, setLook] = useState({ phase: 'idle' })
  const [shown, setShown] = useState(PAGE)
  useEffect(() => setShown(PAGE), [key, q, band, testIn, near])

  const { rows } = scored[key]
  const pool = rows.filter((s) => testIn || !TEST_IN.has(s.type))
  const words = q.trim().toLowerCase()
  let list = pool.filter((s) => (band === 'all' || s.band === band)
    && (!words || `${s.name} ${s.short} ${areas[s.area]?.name ?? ''} ${s.zip}`.toLowerCase().includes(words)))
  if (near) list = list.map((s) => ({ ...s, dist: miles(near, s) })).sort((a, b) => a.dist - b.dist)
  const above = pool.filter((s) => s.band === 'above').length

  async function find(e) {
    e.preventDefault()
    if (!addr.trim()) return
    setLook({ phase: 'looking' })
    try {
      const at = await locate(addr)
      if (!at) return setLook({ phase: 'error', msg: "Couldn't find that in Chicago. Try a house number and street, like 5000 S Ellis Ave." })
      setNear(at)
      setLook({ phase: 'idle' })
    } catch (err) { setLook({ phase: 'error', msg: `Address search didn't answer: ${err.message}.` }) }
  }

  return (
    <>
      <section className="landing-hero">
        <h1>Which Chicago public schools beat the odds?</h1>
        <p className="lede">Schools that serve more low-income students tend to post lower numbers. Pulse Schools draws that line from CPS's own data, then shows which schools land well above it and which land below.</p>
        <form className="landing-search" onSubmit={find} role="search">
          <label htmlFor="addr" className="visually-hidden">Street address</label>
          <input id="addr" value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Schools near an address, like 5000 S Ellis Ave"
            autoComplete="street-address" disabled={look.phase === 'looking'} />
          <button className="go-btn" disabled={look.phase === 'looking' || !addr.trim()}>Find nearby</button>
        </form>
        <p className="muted small-note">Your address is looked up with OpenStreetMap and never saved or put in the link.</p>
        {look.phase === 'looking' && <p className="muted" role="status">Finding the address…</p>}
        {look.phase === 'error' && <p className="error" role="alert">{look.msg}</p>}
      </section>

      <div className="tabs" role="group" aria-label="Measure">
        {Object.entries(MEASURES).map(([k, m]) => (
          <button key={k} className="tab" aria-pressed={k === key} onClick={() => setKey(k)}>{m.label}</button>
        ))}
      </div>
      <p className="headline"><strong>{above}</strong> of {pool.length} {MEASURES[key].who} beat the odds on {MEASURES[key].short}.</p>

      <div className="filters">
        <label>Search by name, neighborhood or ZIP
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Austin, Jones, 60623" />
        </label>
        <label>Show
          <select value={band} onChange={(e) => setBand(e.target.value)}>
            <option value="all">All schools</option>
            <option value="above">Beats the odds</option>
            <option value="expected">About as expected</option>
            <option value="below">Below expected</option>
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={testIn} onChange={(e) => setTestIn(e.target.checked)} />Include schools that admit by test</label>
      </div>
      {near && <p className="muted near">Sorted by distance from your address. <button className="link" onClick={() => setNear(null)}>Sort by how far above expected instead</button></p>}

      <p className="muted" aria-live="polite">{list.length} school{list.length === 1 ? '' : 's'}{list.length > shown ? `, showing the first ${shown}` : ''}.</p>
      <ol className="nearest schools">
        {list.slice(0, shown).map((s) => (
          <li key={s.id}>
            <a href={`#/school/${s.id}`} className="row">
              <span className="row-main">
                <b>{s.name}</b>
                <span className="muted">{areas[s.area]?.name ?? 'Chicago'} · {s.type ?? s.level}{TEST_IN.has(s.type) ? ' (admits by test)' : ''} · {pct(s.low)} low-income{s.dist != null ? ` · ${s.dist.toFixed(1)} mi` : ''}</span>
              </span>
              <span className="row-num">
                <span>{fmt(key, s[key])} <span className="muted">vs {fmt(key, s.expected)} expected</span></span>
                <span className={`badge ${s.band}`}>{BAND[s.band]} {gapText(key, s.gap)}</span>
              </span>
            </a>
          </li>
        ))}
      </ol>
      {list.length > shown && <button className="btn" onClick={() => setShown(shown + PAGE)}>Show {Math.min(PAGE, list.length - shown)} more</button>}
      <p className="muted small-note">{total - rows.length} of {total} schools have no comparable number for this measure, so they aren't listed under it.</p>
    </>
  )
}

function SchoolPage({ s, scored, areas }) {
  const area = areas[s.area]
  const results = Object.keys(MEASURES).map((k) => [k, scored[k].rows.find((r) => r.id === s.id), scored[k]])
  useEffect(() => { document.title = `${s.name} · Pulse Schools`; return () => { document.title = 'Pulse Schools' } }, [s])
  return (
    <section aria-labelledby="school-h">
      <p><a href="#/" className="back"><ArrowLeft size={16} aria-hidden="true" /> All schools</a></p>
      <div className="hero">
        <div>
          <h2 id="school-h">{s.name}</h2>
          <p className="muted"><MapPin size={14} aria-hidden="true" /> {s.address}, {s.zip} · {area?.name ?? 'Chicago'} · {s.type ?? s.level}</p>
          {TEST_IN.has(s.type) && <p className="note">This school admits students by test, so beating the line is partly about who it admits.</p>}
        </div>
      </div>

      <div className="kpis">
        <div className="kpi"><span className="muted">Students</span><strong>{s.enrolled?.toLocaleString() ?? 'n/a'}</strong></div>
        <div className="kpi"><span className="muted">Low-income students</span><strong>{s.low == null ? 'n/a' : pct(s.low)}</strong></div>
        <div className="kpi"><span className="muted">{area?.name ?? 'Neighborhood'} households under $25k</span><strong>{area?.low25 == null ? 'n/a' : pct(area.low25)}</strong></div>
      </div>

      {results.map(([k, r, { lines }]) => {
        if (!r) return null
        const g = s.level === 'HS' ? 'HS' : 'ES'
        const group = scored[k].rows.filter((x) => (x.level === 'HS' ? 'HS' : 'ES') === g && !TEST_IN.has(x.type))
        return (
          <div key={k} className={`hero verdict ${r.band}`}>
            <div>
              <h3>{MEASURES[k].label}</h3>
              <p className="headline"><strong>{fmt(k, r[k])}</strong> against <strong>{fmt(k, r.expected)}</strong> expected for a school where {pct(s.low)} of students are low-income: <b>{BAND[r.band].toLowerCase()}</b> ({gapText(k, r.gap)}).</p>
              {k === 'att' && s.attPrev != null && <p className="muted">The year before: {fmt(k, s.attPrev)}.</p>}
              <Scatter rows={group} me={r} line={lines[g]} k={k} />
            </div>
          </div>
        )
      })}
      {results.every(([, r]) => !r) && <p className="muted">CPS has no attendance, SAT or graduation number for this school that can be compared fairly (alternative, special education and virtual schools are left out).</p>}

      <div className="act">
        <p>Enrollment rules, programs and the full CPS report card are on the school's CPS page.</p>
        {s.url && <a className="btn" href={s.url} target="_blank" rel="noopener noreferrer">CPS school profile <ExternalLink size={16} aria-hidden="true" /></a>}
      </div>
    </section>
  )
}

// Every comparable school as a dot (low-income share across, measure up), the expected line, and this school in gold.
function Scatter({ rows, me, line, k }) {
  const W = 560, H = 220, P = 34
  const ys = [...rows.map((r) => r[k]), me[k]]
  const lo = Math.min(...ys), hi = Math.max(...ys)
  const x = (v) => P + v * (W - P - 8)
  const y = (v) => H - P - ((v - lo) / (hi - lo || 1)) * (H - P - 10)
  const unit = k === 'sat' ? '' : '%'
  return (
    <svg className="scatter" viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`${rows.length} comparable schools by low-income share and ${MEASURES[k].short}; this school is the gold dot`}>
      {rows.map((r) => <circle key={r.id} cx={x(r.low)} cy={y(r[k])} r="2.6" className={`dot ${r.band}`} />)}
      <line x1={x(0)} y1={y(line.intercept)} x2={x(1)} y2={y(line.intercept + line.slope)} className="fitline" />
      <circle cx={x(me.low)} cy={y(me[k])} r="7" className="me" />
      <text x={P} y={H - 8} className="axis">0% low-income</text>
      <text x={W - 8} y={H - 8} className="axis" textAnchor="end">100%</text>
      <text x={4} y={y(hi) + 4} className="axis">{Math.round(hi)}{unit}</text>
      <text x={4} y={y(lo)} className="axis">{Math.round(lo)}{unit}</text>
    </svg>
  )
}

function Method({ data, scored }) {
  const src = Object.fromEntries(data.sources.map((s) => [s.key, s]))
  const link = (s) => <a href={`https://data.cityofchicago.org/d/${s.id}`}>{s.name}</a>
  const r = (k, g) => scored[k].lines[g]?.r.toFixed(2)
  return (
    <details className="method">
      <summary>How this works, and what it can't tell you</summary>
      <p>For each measure, every comparable school is a dot: how many of its students are low-income across, its result up. A straight line through the dots gives the result you'd expect at that income level. A school more than one typical miss above its line beats the odds; more than one below is below expected. Typically one school in five to ten lands on each side.</p>
      <p>Elementary and middle schools get one line and high schools another. How strongly income predicts the result varies a lot (r is the correlation, from −1 to 1): attendance r = {r('att', 'ES')} for elementary schools and {r('att', 'HS')} for high schools, SAT r = {r('sat', 'HS')}, graduation r = {r('grad', 'HS')}. Where r is near zero the line is almost flat, so the comparison is close to plain citywide average.</p>
      <p>This is correlation, not cause. A school's number reflects its students, families and programs as much as its teaching. Many students attend a school outside their own neighborhood, which is why the line uses the school's own students, not the neighborhood's income. Schools that admit by test are shown against the line but not used to draw it; alternative, special education and virtual schools are left out.</p>
      <ul>
        <li>Attendance, SAT and graduation: {link(src.outcomes)} ({src.outcomes.rows} schools, updated {day(src.outcomes.updated)}). CPS says this report is built on 2023-24 data. Attendance is the newest year in it; SAT is the school's 11th grade average; graduation is the newest 4-year rate.</li>
        <li>Low-income share: {link(src.enrollment)} ({src.enrollment.rows} schools, published {day(src.enrollment.updated)}). Its school year column reads 2022-2023, so enrollment may be a year older than the outcomes.</li>
        <li>Neighborhood income, for context only: {link(src.income)}, ACS 5-year estimates ending {data.acsYear}, and {link(src.areas)}, the same sources <a href={PULSE}>Pulse</a> uses.</li>
        <li>Not used: CPS's old SQRP ratings (its SY2024-25 school profiles say "Inability to Rate" for 648 of 652 schools) and test scores for elementary schools (this report says "No data available" for them).</li>
      </ul>
      <p className="small-note">Snapshot saved {day(data.savedAt)}.</p>
    </details>
  )
}
