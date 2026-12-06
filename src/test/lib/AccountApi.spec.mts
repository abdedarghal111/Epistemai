/**
 * Tests de la cuenta (AccountApi): las iniciales de un usuario y las comprobaciones de su contraseña (initials,
 * newPasswordError y normalizePassword).
 */
import { initials, MAX_PASSWORD, newPasswordError, normalizePassword } from '@lib/api/AccountApi.mjs'

describe('AccountApi', () => {
    describe('newPasswordError', () => {
        it('admite cualquier carácter y cuenta el máximo en bytes, como bcrypt', () => {
            for (const ok of ['contraseña', '🎄🎅🎁🦌🔔🌟⛄❄', 'a'.repeat(MAX_PASSWORD), 'ñ'.repeat(MAX_PASSWORD / 2)]) {
                expect(newPasswordError(ok)).withContext(ok.slice(0, 20)).toBeNull()
            }
            expect(newPasswordError('corta')).toContain('al menos 8')
            expect(newPasswordError('🎄🎄🎄🎄')).toContain('al menos 8')
            expect(newPasswordError('a'.repeat(MAX_PASSWORD + 1))).toContain('demasiado larga')
            expect(newPasswordError('ñ'.repeat(MAX_PASSWORD / 2 + 1))).toContain('demasiado larga')
        })

        it('guarda igual una letra con tilde escrita en un carácter o en dos', () => {
            expect(normalizePassword('José-secreto')).toBe(normalizePassword('José-secreto'))
        })
    })

    describe('initials', () => {
        it('toma los dos primeros caracteres enteros, sin partir emojis', () => {
            expect(initials('jefa')).toBe('JE')
            expect(initials('ángel')).toBe('ÁN')
            expect(initials('a🎄b')).toBe('A🎄')
            expect(initials('🎄🎅x')).toBe('🎄🎅')
            expect(initials('x')).toBe('X')
            for (const name of ['a🎄b', '🎄x', 'ñ😀']) {
                expect(initials(name)).withContext(name).not.toMatch(/\p{Cs}/u)
            }
        })
    })
})
