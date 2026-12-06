/**
 * Tests de las fechas (shortDate): los días y los momentos en ISO, con y sin el año, en la hora local.
 */
import { shortDate } from '@lib/Dates.mjs'

describe('Dates tests', () => {
    it('Writes a short date with and without the year', () => {
        expect(shortDate('2026-12-31')).toBe('31 dic')
        expect(shortDate('2026-01-01', true)).toBe('1 ene 2026')
        expect(shortDate(new Date(2026, 5, 15, 23, 59).toISOString())).toBe('15 jun')
    })
})
