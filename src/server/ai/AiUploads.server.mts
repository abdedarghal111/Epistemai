/**
 * Las subidas de la IA: los enlaces de un solo uso con los que la IA sube un archivo a la biblioteca desde su propio
 * entorno, en nombre de un usuario (@see AI_UPLOAD_API_URL en /src/lib/api/AiApi.mts). Se guardan solo en memoria,
 * cada una con un id aleatorio, caducan a los UPLOAD_MS y se usan una sola vez.
 */
import { randomBytes } from 'crypto'

/** Una subida: el nombre del archivo que la IA va a subir en nombre de un usuario. */
export interface AiUpload {
    userId: number
    name: string
    expiresAt: number
}

export class AiUploads {
    /** Cuánto dura un enlace de subida sin usar (10 minutos). */
    static readonly UPLOAD_MS = 10 * 60 * 1000

    /** Los enlaces sin usar que puede tener a la vez un usuario. */
    static readonly MAX_PER_USER = 20

    /** Los enlaces sin usar, por su id. */
    static readonly uploads = new Map<string, AiUpload>()

    /**
     * Crea un enlace de subida
     *
     * @param userId - El usuario en cuyo nombre actúa la IA
     * @param name - El nombre del archivo (ya limpio)
     * @returns El id del enlace, o null si el usuario ya tiene MAX_PER_USER sin usar
     */
    static create(userId: number, name: string): string | null {
        AiUploads.cleanup()
        let pending = [...AiUploads.uploads.values()].filter(upload => upload.userId === userId).length
        if (pending >= AiUploads.MAX_PER_USER) {
            return null
        }
        let id = randomBytes(32).toString('base64url')
        AiUploads.uploads.set(id, { userId, name, expiresAt: Date.now() + AiUploads.UPLOAD_MS })
        return id
    }

    /**
     * Un enlace sin usar
     *
     * @param id - El id del enlace
     * @returns La subida, o null si no existe o ha caducado
     */
    static find(id: unknown): AiUpload | null {
        let upload = typeof id === 'string' ? AiUploads.uploads.get(id) : undefined
        return upload === undefined || upload.expiresAt <= Date.now() ? null : upload
    }

    /**
     * Saca un enlace sin usar, que deja de existir
     *
     * @param id - El id del enlace
     * @returns La subida, o null si no existe o ha caducado
     */
    static take(id: unknown): AiUpload | null {
        let upload = AiUploads.find(id)
        if (upload !== null) {
            AiUploads.uploads.delete(id as string)
        }
        return upload
    }

    /**
     * Borra los enlaces sin usar de un usuario
     *
     * @param userId - El id del usuario
     */
    static endUserUploads(userId: number) {
        for (const [id, upload] of AiUploads.uploads) {
            if (upload.userId === userId) {
                AiUploads.uploads.delete(id)
            }
        }
    }

    /**
     * Borra los enlaces caducados
     */
    static cleanup() {
        let now = Date.now()
        for (const [id, upload] of AiUploads.uploads) {
            if (upload.expiresAt <= now) {
                AiUploads.uploads.delete(id)
            }
        }
    }
}
