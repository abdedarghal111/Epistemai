/**
 * Modelo archivo subido: un archivo guardado en UPLOADS_FOLDER_PATH/<folder>/<key> (@see FileStorage), con el nombre
 * con el que se subió, su tipo, su tamaño, su huella SHA-256, quién lo subió y quién lo puede ver (@see VISIBILITIES y
 * FileAccess). Es un archivo de la biblioteca. Al borrarlo, se borra también del disco.
 */
import { rm } from "fs/promises"
import { resolve } from "path"
import { DataTypes } from "sequelize"
import { BaseModel } from "@server/database/BaseModel.server.mjs"
import { UPLOADS_FOLDER_PATH } from "@server/core/paths.server.mjs"
import { User } from "@server/database/models/User.server.mjs"
import { VISIBILITIES, type Visibility } from "@lib/api/FilesApi.mjs"

export class StoredFile extends BaseModel {
    // el nombre del archivo en el disco: 32 caracteres hexadecimales aleatorios
    declare key: string
    // la carpeta del mes en que se subió: "AAAA-MM"
    declare folder: string
    declare name: string
    declare type: string
    declare bytes: number
    declare sha256: string
    declare uploadedById: number | null
    declare visibility: Visibility
    declare createdAt: Date

    static override table = 'files'
    static override label = 'El archivo'
    static override relations = [
        { field: 'uploadedById', model: () => User, as: 'uploadedBy', inverse: 'files', onDelete: 'SET NULL' as const },
    ]

    static override columns() {
        return {
            id: {
                type: DataTypes.INTEGER.UNSIGNED,
                autoIncrement: true,
                primaryKey: true
            },
            key: {
                type: DataTypes.STRING(32),
                allowNull: false,
                unique: true
            },
            folder: {
                type: DataTypes.STRING(7),
                allowNull: false
            },
            name: {
                type: DataTypes.STRING(200),
                allowNull: false
            },
            type: {
                type: DataTypes.STRING(100),
                allowNull: false
            },
            bytes: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: false
            },
            sha256: {
                type: DataTypes.STRING(64),
                allowNull: false
            },
            uploadedById: {
                type: DataTypes.INTEGER.UNSIGNED,
                allowNull: true
            },
            visibility: {
                type: DataTypes.STRING(20),
                allowNull: false,
                defaultValue: 'team',
                validate: { isIn: [VISIBILITIES] }
            }
        }
    }

    /**
     * La ruta del archivo en el disco
     */
    get path(): string {
        return resolve(UPLOADS_FOLDER_PATH, this.folder, this.key)
    }

    /**
     * Borra el archivo del disco
     */
    override async removed() {
        await rm(this.path, { force: true })
    }
}
