/**
 * Script de terminal que restaura una copia de seguridad de los datos locales (local_data).
 */
import { cpSync, existsSync, globSync } from 'fs'
import { resolve, basename } from 'path'
import { BACKUP_LOCAL_DATA_PATH, LOCAL_DATA_PATH } from '@server/core/paths.server.mjs'
import { type EntryType, prompt } from '@src/scripts/main.server.mjs'
import { NOT_COPIED } from '@server/core/VersionController.server.mjs'
import 'colors'

export const main: EntryType = async (rl) => {
    const versionFolders = globSync(resolve(BACKUP_LOCAL_DATA_PATH, 'local_data_v*')).sort()
    const oldFolder = resolve(BACKUP_LOCAL_DATA_PATH, 'local_data_old')
    // local_data_old se añade al final si existe (generado por este mismo script al restaurar)
    const backupFolders = existsSync(oldFolder)
        ? [...versionFolders, oldFolder]
        : versionFolders

    if (backupFolders.length === 0) {
        return {
            success: false,
            message: 'No hay copias de seguridad disponibles.'
        }
    }

    console.log('Copias de seguridad disponibles:'.cyan)
    backupFolders.forEach((folder, index) => {
        console.log(`- ${index + 1}: ${basename(folder)}`.green)
    })

    const answer = await prompt('Elige la copia de seguridad a restaurar: '.yellow)
    const index = parseInt(answer.trim()) - 1

    if (isNaN(index) || index < 0 || index >= backupFolders.length) {
        return {
            success: false,
            message: 'Selección inválida.'
        }
    }

    const selectedPath = backupFolders[index]!
    const selectedName = basename(selectedPath)

    if (!existsSync(selectedPath)) {
        return {
            success: false,
            message: `La copia de seguridad ${selectedName} no existe.`
        }
    }

    console.log(`\nVas a restaurar: ${selectedName}`.yellow)
    console.log('Esto sobreescribirá todos los datos actuales de local_data (sqlite, configuración, sesiones).'.red)
    console.log('Los archivos subidos (uploads) no se tocan.'.yellow)
    console.log('\n⚠  ADVERTENCIA: Esta operación no se puede deshacer.'.red)
    console.log('   Los datos actuales se guardarán en local_data_old antes de sobreescribir.'.yellow)

    const confirm = await prompt('¿Estás seguro? [si/no]: '.red)
    if (confirm.trim().toLowerCase() !== 'si') {
        return {
            success: false,
            message: 'Operación cancelada.'
        }
    }

    const oldBackupPath = resolve(BACKUP_LOCAL_DATA_PATH, 'local_data_old')
    const currentFiles = globSync(resolve(LOCAL_DATA_PATH, '*'))
        .filter(f => !NOT_COPIED.includes(basename(f)))
    for (const file of currentFiles) {
        cpSync(file, resolve(oldBackupPath, basename(file)), {
            force: true,
            preserveTimestamps: true,
            recursive: true
        })
    }
    console.log(`Datos actuales guardados en local_data_old`.cyan)

    const files = globSync(resolve(selectedPath, '*')).filter(f => !NOT_COPIED.includes(basename(f)))
    for (const file of files) {
        cpSync(file, resolve(LOCAL_DATA_PATH, basename(file)), {
            force: true,
            preserveTimestamps: true,
            recursive: true
        })
    }

    return {
        success: true,
        message: `Copia de seguridad ${selectedName} restaurada correctamente. Reinicia el servidor.`.green
    }
}
