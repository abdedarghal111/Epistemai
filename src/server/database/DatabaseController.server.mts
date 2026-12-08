/**
 * Controlador de la base de datos sqlite: abre la conexión de sequelize y registra en ella los modelos (MODELS) con
 * sus relaciones (@see BaseModel).
 */
import { STORAGE_DB_FILE_PATH } from "@server/core/paths.server.mjs"
import { Sequelize, Transaction } from "sequelize"
import { Logger } from "@server/core/Logger.server.mjs"
import { getGlobalDotEnvInstance } from "@server/utils/DotEnvManager.server.mjs"
import type { BaseModel } from "@server/database/BaseModel.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { StoredFile } from "@server/database/models/StoredFile.server.mjs"
import { FileAccess } from "@server/database/models/FileAccess.server.mjs"
import { FileLink } from "@server/database/models/FileLink.server.mjs"
import { Document } from "@server/database/models/Document.server.mjs"
import { DocumentVersion } from "@server/database/models/DocumentVersion.server.mjs"
import { DocumentFile } from "@server/database/models/DocumentFile.server.mjs"
import { DocumentLink } from "@server/database/models/DocumentLink.server.mjs"
import { ErrorLog } from "@server/database/models/ErrorLog.server.mjs"
import { AiGrant } from "@server/database/models/AiGrant.server.mjs"
import { LoginBlock } from "@server/database/models/LoginBlock.server.mjs"
import { LoginDay } from "@server/database/models/LoginDay.server.mjs"

/**
 * Los modelos de la base de datos. Un modelo nuevo se añade aquí; si no, no tiene tabla.
 */
const MODELS: (typeof BaseModel)[] = [
    User,
    StoredFile,
    FileAccess,
    FileLink,
    Document,
    DocumentVersion,
    DocumentFile,
    DocumentLink,
    ErrorLog,
    LoginBlock,
    LoginDay,
    AiGrant,
]

/**
 * Controlador de la base de datos
 */
export class DatabaseController {
    /** La conexión (la abre init()). */
    static sequelize: Sequelize

    /** Si se muestran en el log las consultas. */
    static showLogs = false

    /**
     * Abre la conexión y registra en ella los modelos con sus relaciones; hay que llamarlo antes de usar la base de
     * datos
     *
     * @param storage - El archivo de la base de datos (':memory:': en memoria)
     */
    static init(storage = STORAGE_DB_FILE_PATH) {
        Logger.info(`Iniciando la base de datos`)
        DatabaseController.sequelize = new Sequelize({
            dialect: 'sqlite',
            storage,
            logging: (msg, benchmark) => {
                if (msg.includes('ERROR')) {
                    Logger.error(`${benchmark}ms | ${msg}`, -1)
                } else if (DatabaseController.showLogs) {
                    Logger.log(`${benchmark}ms | ${msg}`, -1)
                }
            },
            benchmark: true
        })
        for (const model of MODELS) {
            model.setup(DatabaseController.sequelize)
        }
        for (const model of MODELS) {
            model.associate()
        }
        Logger.success(`Base de datos iniciada`, 2)
    }

    /**
     * Actualiza si se muestran las consultas en el log (SHOW_DATABASE_LOGS del .env)
     */
    static async updateShowLogsFromEnvVar() {
        let dotenv = await getGlobalDotEnvInstance()
        DatabaseController.showLogs = await dotenv.getBoolean('SHOW_DATABASE_LOGS')
    }

    /**
     * Crea las tablas que no existen (sin cambiar las que ya hay: eso se hace en versionFixes)
     */
    static async sync() {
        Logger.info(`Sincronizando la base de datos`)
        await DatabaseController.sequelize.sync()
        Logger.success(`Base de datos sincronizada`, 2)
    }

    /**
     * Inicia una transacción exclusiva
     */
    static async startTransaction(): Promise<Transaction> {
        return await DatabaseController.sequelize.transaction({ type: Transaction.TYPES.EXCLUSIVE })
    }
}
