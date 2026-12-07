/**
 * Los roles de los usuarios y los tipos de ACCOUNT_API_URL: los datos de la cuenta con la sesión iniciada y el cambio
 * de su contraseña (@see /src/web/routes/api/account/route.server.mts y /src/web/components/Account.svelte).
 */

/**
 * Los roles: `admin` lo hace todo, también gestionar los usuarios; `editor` crea y cambia, pero no borra; `visitor`
 * solo consulta.
 */
export const ROLES = ['admin', 'editor', 'visitor'] as const

/** El rol de un usuario. */
export type Role = typeof ROLES[number]

/** El nombre de cada rol en la web. */
export const ROLE_NAMES: Record<Role, string> = { admin: 'Administración', editor: 'Edición', visitor: 'Lectura' }

/** Lo que puede hacer cada rol, en la web. */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
    admin: 'Lo hace todo: también borra y gestiona los usuarios.',
    editor: 'Crea y cambia, pero no borra.',
    visitor: 'Solo consulta.',
}

/**
 * Si un rol puede crear y cambiar
 *
 * @param role - El rol
 */
export function canEdit(role: Role): boolean {
    return role !== 'visitor'
}

/**
 * Si un rol puede borrar
 *
 * @param role - El rol
 */
export function canDelete(role: Role): boolean {
    return role === 'admin'
}

/**
 * Las iniciales de un usuario: los dos primeros caracteres de su nombre (enteros, aunque sean emojis), en mayúsculas
 *
 * @param username - El nombre de usuario
 */
export function initials(username: string): string {
    return Array.from(username).slice(0, 2).join('').toUpperCase()
}

/** La url de la API de la cuenta. */
export const ACCOUNT_API_URL = '/api/account'

/** GET ACCOUNT_API_URL: el usuario con la sesión iniciada y, si es admin, cuántos errores hay sin ver. */
export namespace GETAccountType {
    export interface server {
        username: string
        role: Role
        // los errores del registro y los bloqueos de entrada sin ver (0 si no es admin)
        unseenErrors: number
    }
}

/** El largo mínimo de una contraseña, en caracteres, y el máximo, en bytes de UTF-8 (lo que lee bcrypt). */
export const MIN_PASSWORD = 8
export const MAX_PASSWORD = 72

/**
 * Una contraseña en la forma NFC, la que se guarda y se comprueba (la misma escriba el teclado una letra con tilde en
 * un carácter o en dos)
 *
 * @param password - La contraseña
 */
export function normalizePassword(password: string): string {
    return password.normalize('NFC')
}

/**
 * Por qué no vale una contraseña nueva: admite cualquier carácter, emojis incluidos, con al menos MIN_PASSWORD
 * caracteres y como mucho MAX_PASSWORD bytes
 *
 * @param password - La contraseña
 * @returns El mensaje, o null si vale
 */
export function newPasswordError(password: string): string | null {
    let normal = normalizePassword(password)
    if (Array.from(normal).length < MIN_PASSWORD) {
        return `La contraseña tiene que tener al menos ${MIN_PASSWORD} caracteres`
    }
    if (new TextEncoder().encode(normal).length > MAX_PASSWORD) {
        return 'La contraseña es demasiado larga: las letras con tilde y los emojis ocupan más de un carácter'
    }
    return null
}

/** PATCH ACCOUNT_API_URL: cambia la contraseña del usuario de la sesión, con la actual para confirmarlo. */
export namespace PATCHAccountType {
    export interface client {
        currentPassword: string
        newPassword: string
    }
    export interface server {
        message: string
    }
}
