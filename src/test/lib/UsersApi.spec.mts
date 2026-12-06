/**
 * Tests de los usuarios (UsersApi): la limpieza de los nombres de usuario (cleanUsername).
 */
import { cleanUsername, MAX_USERNAME } from '@lib/api/UsersApi.mjs'

describe('UsersApi', () => {
    describe('cleanUsername', () => {
        it('deja los nombres de usuario con sus mayúsculas, con letras sin tilde, números y . _ -', () => {
            expect(cleanUsername(' Ana ')).toBe('Ana')
            expect(cleanUsername('jefa.equipo_2-b')).toBe('jefa.equipo_2-b')
            for (const wrong of ['ab', 'x'.repeat(MAX_USERNAME + 1), 'ana maría', 'ángel', 'ñandú', 'ana🎄', 'аna', 'ana@casa', 'ＡＮＡ', 'ı', null]) {
                expect(cleanUsername(wrong)).withContext(JSON.stringify(wrong)).toBeNull()
            }
        })
    })
})
