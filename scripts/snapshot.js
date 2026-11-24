// Saves CPS school outcomes, enrollment and neighborhood income to public/snapshot.json (`npm run snapshot`).
// The app reads only this file: the portal is slow, and these datasets change once a year.
//  - Outcomes:   School Progress Reports SY2425 (twrw-chuq), which CPS says is built on 2023-24 data
//  - Enrollment: School Profile Information SY2324 (cu4u-b4d9), total and low-income student counts
//  - Neighborhoods: community area shapes (igwz-8jzy) and ACS 5-year income by area (t68z-cikk), as in Pulse
import { writeFileSync } from 'node:fs'
import { areaOf } from '../src/score.js'

const B = 'https://data.cityofchicago.org'
const IDS = { outcomes: 'twrw-chuq', enrollment: 'cu4u-b4d9', areas: 'igwz-8jzy', income: 't68z-cikk' }

// The portal answers "Service unavailable" often, so retry (from Pulse's scripts/extras.js).
async function get(path) {
  for (let i = 0; i < 6; i++) {
    const res = await fetch(`${B}${path}`, { signal: AbortSignal.timeout(90_000) }).catch(() => null)
    if (res?.ok) return res.json()
    await new Promise((r) => setTimeout(r, 3000))
  }
  throw new Error(`Chicago Data Portal kept failing: ${path}`)
}
const rows = (id, params, ext = 'json') => get(`/resource/${id}.${ext}?` + new URLSearchParams({ $limit: 50000, ...params }))
const num = (v) => (v == null || v === '' || !isFinite(+v) ? null : +v)
const title = (s) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())
const INCOME_BINS = ['under_25_000', '_25_000_to_49_999', '_50_000_to_74_999', '_75_000_to_125_000', '_125_000']

const [outcomes, enrollment, geo, acs, ...meta] = await Promise.all([
  rows(IDS.outcomes, {}),
  rows(IDS.enrollment, { $select: 'school_id, student_count_total, student_count_low_income' }),
  rows(IDS.areas, {}, 'geojson'),
  rows(IDS.income, { $select: ['community_area', 'acs_year', ...INCOME_BINS].join() }),
  ...Object.values(IDS).map((id) => get(`/api/views/${id}.json`)),
])

const enr = Object.fromEntries(enrollment.map((r) => [r.school_id, r]))
const lowByName = Object.fromEntries(acs.map((r) => [r.community_area, +r.under_25_000 / INCOME_BINS.reduce((s, b) => s + +r[b], 0)]))
const areas = Object.fromEntries(geo.features.map(({ properties: p }) => [p.area_numbe, { name: title(p.community), low25: lowByName[p.community] ?? null }]))

const schools = outcomes.map((r) => {
  const e = enr[r.school_id]
  const total = num(e?.student_count_total), low = num(e?.student_count_low_income)
  const lat = num(r.school_latitude), lng = num(r.school_longitude)
  return {
    id: r.school_id, name: r.long_name, short: r.short_name, type: r.school_type ?? null, level: r.primary_category,
    address: r.address, zip: r.zip, lat, lng, url: r.cps_school_profile?.url ?? null,
    enrolled: total, low: total && low != null ? Math.min(1, low / total) : null,
    att: num(r.student_attendance_year_2), attPrev: num(r.student_attendance_year_1),
    sat: num(r.sat_grade_11_score_school) || null,   // 0 means no SAT data
    grad: num(r.graduation_4_year_school),
    area: areaOf(geo.features, lng, lat),
  }
})

const sources = Object.entries(IDS).map(([k, id], i) => ({
  key: k, id, name: meta[i].name, updated: new Date(meta[i].rowsUpdatedAt * 1000).toISOString().slice(0, 10),
  rows: { outcomes: outcomes.length, enrollment: enrollment.length, areas: geo.features.length, income: acs.length }[k],
}))
const file = new URL('../public/snapshot.json', import.meta.url)
writeFileSync(file, JSON.stringify({ schools, areas, sources, acsYear: acs[0]?.acs_year, savedAt: new Date().toISOString() }))
console.log(`saved ${schools.length} schools (${schools.filter((s) => s.low != null).length} with enrollment, ${schools.filter((s) => s.area).length} placed in a neighborhood)`)
console.table(sources)
