/**
 * Los tipos de USERS_API_URL y USER_PASSWORD_API_URL, la gestión de los usuarios por un admin, y la validación de los
 * datos de un usuario, la misma en la web y en el servidor (@see /src/web/routes/api/users/ y
 * /src/web/components/Users.svelte).
 */
import { isObject, text } from '@lib/Fields.mjs'
import { ROLES, type Role } from '@lib/api/AccountApi.mjs'

/** La página de los usuarios. */
export const USERS_URL = '/users'

/** La url de la API de los usuarios. */
export const USERS_API_URL = '/api/users'

/** La url de la API que da una contraseña nueva a un usuario. */
export const USER_PASSWORD_API_URL = '/api/users/password'

/** El largo mínimo y máximo del nombre de usuario. */
export const MIN_USERNAME = 3
export const MAX_USERNAME = 50

/** Los caracteres de un nombre de usuario: letras sin tilde, números, punto, guion y guion bajo. */
const USERNAME_CHARS = /^[A-Za-z0-9._-]+$/

/**
 * Un nombre de usuario limpio con text(), con sus mayúsculas y minúsculas
 *
 * @param value - El valor recibido
 * @returns El nombre, o null si lleva otros caracteres que los de USERNAME_CHARS o su largo no está entre MIN_USERNAME
 * y MAX_USERNAME
 */
export function cleanUsername(value: unknown): string | null {
    let username = text(value, MAX_USERNAME, MIN_USERNAME)
    return username !== null && USERNAME_CHARS.test(username) ? username : null
}

/** Los campos de un usuario que se pueden cambiar. */
export interface UserFields {
    username: string
    role: Role
}

/** Un usuario, tal como lo envía el servidor. */
export interface User extends UserFields {
    id: number
    // cuándo se creó, en ISO
    createdAt: string
}

/** GET USERS_API_URL: todos los usuarios y el id del usuario de la sesión. */
export namespace GETUsersType {
    export interface server {
        me: number
        users: User[]
    }
}

/** POST USERS_API_URL: crea un usuario con una contraseña aleatoria y lo devuelve con ella. */
export namespace POSTUsersType {
    export type client = UserFields
    export interface server {
        user: User
        password: string
    }
}

/** PATCH USERS_API_URL: cambia los campos enviados de un usuario y lo devuelve. */
export namespace PATCHUsersType {
    export type client = Partial<UserFields> & { id: number }
    export type server = User
}

/** DELETE USERS_API_URL: borra un usuario. */
export namespace DELETEUsersType {
    export interface client {
        id: number
    }
    export interface server {
        message: string
    }
}

/** POST USER_PASSWORD_API_URL: da una contraseña aleatoria nueva a un usuario y la devuelve. */
export namespace POSTUserPasswordType {
    export interface client {
        id: number
    }
    export interface server {
        password: string
    }
}

/**
 * Valida los campos de un usuario que vienen en unos datos: solo los que lleva, o todos si es un usuario nuevo
 *
 * @param data - Los datos recibidos
 * @param isNew - Si son los de un usuario nuevo
 * @returns Los campos válidos (el nombre, sin espacios a los lados), o el mensaje del primer error
 */
export function validateUser(data: unknown, isNew: boolean): { fields: Partial<UserFields> } | { error: string } {
    if (!isObject(data)) {
        return { error: 'Los datos del usuario no son válidos' }
    }
    let fields: Partial<UserFields> = {}

    if (isNew || data.username !== undefined) {
        let username = cleanUsername(data.username)
        if (username === null) {
            return { error: `El nombre de usuario tiene que tener entre ${MIN_USERNAME} y ${MAX_USERNAME} caracteres: letras sin tilde, números, . _ -` }
        }
        fields.username = username
    }
    if (isNew || data.role !== undefined) {
        if (!ROLES.includes(data.role as Role)) {
            return { error: 'El rol no es válido' }
        }
        fields.role = data.role as Role
    }
    return { fields }
}
