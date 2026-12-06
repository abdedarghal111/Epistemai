/**
 * Script para copiar y pegar el .env.example a .env
 */
import { chmodSync, copyFileSync, existsSync } from 'fs'
import type { EntryType } from '@src/scripts/main.server.mjs'
import 'colors'
import { LOCAL_DATA_PATH } from '@server/core/paths.server.mjs'
import { resolve } from 'path'

export const main: EntryType = async (rl) => {

    let envPath = resolve(LOCAL_DATA_PATH, '.env')

    if (existsSync(envPath)) {
        return {
            success: false,
            message: 'Ya existe un .env creado.'
        }
    }

    let exampleEnvPath = resolve(LOCAL_DATA_PATH, '.env.example')

    copyFileSync(exampleEnvPath, envPath)
    // la configuración del servidor, solo para el usuario del servidor
    chmodSync(envPath, 0o600)

    // devolver el mensaje
    return {
        success: true,
        message: '.env creado correctamente'
    }
}