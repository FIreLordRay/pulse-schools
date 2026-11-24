// Scoring: how far each school lands from what its share of low-income students predicts.
// Pure functions, so the snapshot script, the app and the tests all share them.

// Point-in-polygon for GeoJSON Polygon / MultiPolygon (from Pulse's src/score.js).
export function contains(geometry, [x, y]) {
  const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates
  let inside = false
  for (const ring of polys.flat()) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

// Community area number for a point (from Pulse's scripts/extras.js).
export function areaOf(features, lng, lat) {
  if (!isFinite(lng) || !isFinite(lat)) return null
  return features.find((f) => contains(f.geometry, [lng, lat]))?.properties.area_numbe ?? null
}

export const MEASURES = {
  att: { label: 'Attendance', short: 'attendance', unit: '%', who: 'schools' },
  sat: { label: '11th grade SAT score', short: 'SAT', unit: '', who: 'high schools' },
  grad: { label: '4-year graduation rate', short: 'graduation', unit: '%', who: 'high schools' },
}

// These pick students by test, so beating the line is partly who they admit. Scored, but kept out of the line.
export const TEST_IN = new Set(['Selective enrollment', 'Regional gifted center', 'Classical'])
// Alternative (Citywide-Option), special education and virtual schools serve different students on purpose.
export const SKIP = new Set(['Citywide-Option', 'Special Education', 'Virtual'])

// Straight line through [x, y] points (least squares), plus the typical miss (sd of the gaps) and r.
export function fit(points) {
  const n = points.length
  const mx = points.reduce((s, [x]) => s + x, 0) / n
  const my = points.reduce((s, [, y]) => s + y, 0) / n
  let sxy = 0, sxx = 0, syy = 0
  for (const [x, y] of points) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2 }
  const slope = sxx ? sxy / sxx : 0
  const intercept = my - slope * mx
  const sd = Math.sqrt(points.reduce((s, [x, y]) => s + (y - intercept - slope * x) ** 2, 0) / Math.max(1, n - 2))
  return { slope, intercept, sd, r: sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0, n }
}

// High schools get their own line for attendance: teens miss more school everywhere.
const groupOf = (s) => (s.level === 'HS' ? 'HS' : 'ES')

// Every scoreable school for one measure, with expected value, gap and band. Bands are one typical miss
// either side of the line, so a minority of schools land outside "as expected" (about a sixth each side if gaps were bell-shaped).
export function score(schools, key) {
  const ok = schools.filter((s) => s[key] != null && s.low != null && !SKIP.has(s.type))
  const lines = {}
  for (const g of ['ES', 'HS']) {
    const pts = ok.filter((s) => groupOf(s) === g && !TEST_IN.has(s.type)).map((s) => [s.low, s[key]])
    if (pts.length >= 10) lines[g] = fit(pts)
  }
  const rows = ok.filter((s) => lines[groupOf(s)]).map((s) => {
    const line = lines[groupOf(s)]
    const expected = line.intercept + line.slope * s.low
    const gap = s[key] - expected
    const z = gap / line.sd
    return { ...s, expected, gap, z, band: z >= 1 ? 'above' : z <= -1 ? 'below' : 'expected' }
  })
  return { rows: rows.sort((a, b) => b.z - a.z), lines }
}
