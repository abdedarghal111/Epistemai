/**
 * Las contraseñas de los usuarios: su hash con bcrypt y su comprobación, las dos en la forma NFC, y las contraseñas
 * aleatorias que se dan al crear un usuario o al cambiarle la contraseña.
 */
import bcrypt from 'bcrypt'
import { randomBytes } from 'crypto'
import { normalizePassword } from '@lib/api/AccountApi.mjs'

// las rondas de bcrypt
const ROUNDS = 10

// el largo de las contraseñas aleatorias
const RANDOM_LENGTH = 10

/**
 * El hash de una contraseña
 *
 * @param password - La contraseña
 */
export function hashPassword(password: string): string {
    return bcrypt.hashSync(normalizePassword(password), ROUNDS)
}

/**
 * Comprueba una contraseña con su hash
 *
 * @param password - La contraseña
 * @param hash - El hash guardado
 */
export function checkPassword(password: string, hash: string): Promise<boolean> {
    return bcrypt.compare(normalizePassword(password), hash)
}

/**
 * Una contraseña aleatoria, con letras, números, - y _
 */
export function randomPassword(): string {
    return randomBytes(RANDOM_LENGTH).toString('base64url').slice(0, RANDOM_LENGTH)
}
