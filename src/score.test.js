import { describe, expect, it } from 'vitest'
import { areaOf, fit, score } from './score.js'

describe('fit', () => {
  it('recovers a straight line exactly', () => {
    const line = fit([[0, 95], [0.5, 92.5], [1, 90]])
    expect(line.slope).toBeCloseTo(-5)
    expect(line.intercept).toBeCloseTo(95)
    expect(line.sd).toBeCloseTo(0)
    expect(line.r).toBeCloseTo(-1)
  })
})

// 20 elementary schools on attendance = 95 - 5 * low, give or take 1 point, plus outliers.
const es = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, level: 'ES', type: 'Neighborhood', low: i / 20, att: 95 - 5 * (i / 20) + (i % 2 ? 1 : -1) }))

describe('score', () => {
  it('flags schools well above and below the line for their low-income share', () => {
    const star = { id: 'star', level: 'ES', type: 'Neighborhood', low: 0.9, att: 96 }    // expected about 90.5
    const slump = { id: 'slump', level: 'ES', type: 'Neighborhood', low: 0.1, att: 85 }  // expected about 94.5
    const { rows } = score([...es, star, slump], 'att')
    expect(rows[0].id).toBe('star')
    expect(rows[0].band).toBe('above')
    expect(rows.at(-1).id).toBe('slump')
    expect(rows.at(-1).band).toBe('below')
    expect(rows.find((r) => r.id === 'e4').band).toBe('expected')
  })

  it('keeps test-in schools off the line, skips alternative schools and missing numbers', () => {
    const payton = { id: 'p', level: 'ES', type: 'Selective enrollment', low: 0.3, att: 99 }
    const alt = { id: 'a', level: 'ES', type: 'Citywide-Option', low: 0.9, att: 50 }
    const none = { id: 'n', level: 'ES', type: 'Neighborhood', low: 0.5, att: null }
    const base = score(es, 'att').lines.ES
    const { rows, lines } = score([...es, payton, alt, none], 'att')
    expect(lines.ES.slope).toBeCloseTo(base.slope)        // Payton didn't move the line
    expect(rows.find((r) => r.id === 'p').band).toBe('above')   // but is still scored
    expect(rows.map((r) => r.id)).not.toContain('a')
    expect(rows.map((r) => r.id)).not.toContain('n')
  })

  it('needs at least 10 schools to draw a line for a group', () => {
    const hs = { id: 'h', level: 'HS', type: 'Neighborhood', low: 0.5, att: 80 }
    const { rows, lines } = score([...es, hs], 'att')
    expect(lines.HS).toBeUndefined()
    expect(rows.map((r) => r.id)).not.toContain('h')
  })
})

describe('areaOf', () => {
  const square = { type: 'Feature', properties: { area_numbe: '7' }, geometry: { type: 'Polygon', coordinates: [[[-87.7, 41.8], [-87.6, 41.8], [-87.6, 41.9], [-87.7, 41.9], [-87.7, 41.8]]] } }
  it('places a school inside its neighborhood and nowhere when outside or missing', () => {
    expect(areaOf([square], -87.65, 41.85)).toBe('7')
    expect(areaOf([square], -87.5, 41.85)).toBeNull()
    expect(areaOf([square], NaN, 41.85)).toBeNull()
  })
})
