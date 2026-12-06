/**
 * Plantilla de los modelos de la base de datos. Cada modelo hereda de BaseModel y declara su tabla (table), su nombre
 * en los mensajes (label), sus columnas (columns), las opciones de su tabla (tableOptions) y las relaciones con otros
 * modelos (relations). BaseModel le da:
 *  - setup(): registra la tabla en la conexión, con las comprobaciones de abajo.
 *  - associate(): crea las asociaciones de sequelize de cada relación (belongsTo en este modelo y hasMany en el otro),
 *    sin restricciones en la base de datos.
 *  - Antes de crear o cambiar un registro: comprueba que existe el registro al que apunta cada relación.
 *  - Antes de borrar un registro: aplica la regla de borrado (onDelete) de cada relación que apunta a él.
 *  - Las operaciones masivas (create, update y destroy de varios registros) pasan registro a registro por esas
 *    comprobaciones.
 *  - destroy() va en una transacción, y removed() se llama al confirmarla.
 */
import { Model, type InitOptions, type InstanceDestroyOptions, type ModelAttributes, type Sequelize, type Transaction } from 'sequelize'
import { Logger } from '@server/core/Logger.server.mjs'
import { ModelError } from '@server/database/ModelError.server.mjs'

/** Qué se hace con los registros que apuntan a uno que se borra: dejar su campo en null, borrarlos o impedir el borrado. */
export type OnDelete = 'SET NULL' | 'CASCADE' | 'RESTRICT'

/** Una relación de un modelo con otro: un campo de este modelo que guarda el id de un registro del otro. */
export interface Relation {
    // el campo con el id
    field: string
    // el modelo al que apunta
    model: () => typeof BaseModel
    // el nombre de la relación en este modelo (p. ej. uploadedBy) y en el otro (p. ej. files)
    as: string
    inverse: string
    onDelete: OnDelete
    // el mensaje si RESTRICT impide borrar el registro del otro modelo
    restrictMessage?: string
}

/** Una relación de otro modelo que apunta a este. */
interface IncomingRelation extends Relation {
    source: typeof BaseModel
}

export class BaseModel extends Model {
    declare id: number

    /** El nombre de la tabla. */
    static table: string

    /** El nombre de un registro en los mensajes de error (p. ej. «El usuario»). */
    static label: string

    /** Las relaciones de este modelo con otros. */
    static relations: Relation[] = []

    /** Las relaciones de otros modelos que apuntan a este (las añade associate()). */
    static incoming: IncomingRelation[] = []

    /**
     * Las columnas de la tabla
     */
    static columns(): ModelAttributes {
        return {}
    }

    /**
     * Las opciones de la tabla además del nombre, la conexión y las fechas de creación y cambio (p. ej. sus índices)
     */
    static tableOptions(): Omit<InitOptions, 'sequelize' | 'tableName'> {
        return {}
    }

    /**
     * Registra la tabla del modelo en una conexión, con las comprobaciones de las relaciones
     *
     * @param sequelize - La conexión
     */
    static setup(sequelize: Sequelize) {
        let model = this
        model.incoming = []
        model.init(model.columns(), {
            timestamps: true,
            ...model.tableOptions(),
            tableName: model.table,
            sequelize,
            hooks: {
                beforeCreate: (record, options) => (record as BaseModel).checkRelations(options.transaction),
                beforeUpdate: (record, options) => (record as BaseModel).checkRelations(options.transaction),
                beforeDestroy: (record, options) => (record as BaseModel).applyOnDelete(options.transaction),
                afterDestroy: (record, options) => {
                    let removed = () => (record as BaseModel).removed().catch(error => Logger.logError(error))
                    if (options.transaction) {
                        options.transaction.afterCommit(removed)
                    } else {
                        removed()
                    }
                },
                beforeBulkCreate: (records, options) => {
                    options.individualHooks = model.hasRelations()
                },
                beforeBulkUpdate: (options) => {
                    options.individualHooks = model.hasRelations()
                },
                beforeBulkDestroy: (options) => {
                    options.individualHooks = model.hasRelations()
                },
            },
        })
    }

    /**
     * Crea las asociaciones de sequelize de cada relación del modelo, sin restricciones en la base de datos
     */
    static associate() {
        for (const relation of this.relations) {
            let target = relation.model()
            this.belongsTo(target, { foreignKey: relation.field, as: relation.as, constraints: false })
            target.hasMany(this, { foreignKey: relation.field, as: relation.inverse, constraints: false })
            target.incoming.push({ ...relation, source: this })
        }
    }

    /**
     * Si el modelo apunta a otros o lo apuntan
     */
    static hasRelations(): boolean {
        return this.relations.length > 0 || this.incoming.length > 0
    }

    /**
     * Comprueba que existe el registro al que apunta cada relación que ha cambiado
     *
     * @param transaction - La transacción en la que se guarda el registro
     * @throws ModelError si no se cumple
     */
    async checkRelations(transaction?: Transaction | null) {
        let model = this.constructor as typeof BaseModel
        for (const relation of model.relations) {
            let value = this.get(relation.field) as number | null | undefined
            if (value === null || value === undefined || (!this.isNewRecord && !this.changed(relation.field as keyof this))) {
                continue
            }
            let target = relation.model()
            if ((await target.findByPk(value, { transaction })) === null) {
                throw new ModelError(400, `${target.label} no existe`)
            }
        }
    }

    /**
     * Aplica la regla de borrado de cada relación que apunta al registro: primero comprueba las RESTRICT y después
     * deja en null (SET NULL) o borra (CASCADE) los registros que apuntan a él
     *
     * @param transaction - La transacción en la que se borra el registro
     * @throws ModelError si una relación RESTRICT impide el borrado
     */
    async applyOnDelete(transaction?: Transaction | null) {
        let model = this.constructor as typeof BaseModel
        for (const relation of model.incoming) {
            if (relation.onDelete === 'RESTRICT' && (await relation.source.count({ where: { [relation.field]: this.id }, transaction })) > 0) {
                throw new ModelError(409, relation.restrictMessage ?? `${model.label} tiene registros que dependen de él`)
            }
        }
        for (const relation of model.incoming) {
            let where = { [relation.field]: this.id }
            if (relation.onDelete === 'SET NULL') {
                await relation.source.update({ [relation.field]: null }, { where, transaction })
            } else if (relation.onDelete === 'CASCADE') {
                await relation.source.destroy({ where, transaction })
            }
        }
    }

    /**
     * Borra el registro, con los que dependen de él, en una transacción (si no va ya en una)
     *
     * @param options - Las opciones del borrado
     */
    override async destroy(options: InstanceDestroyOptions = {}): Promise<void> {
        if (options.transaction) {
            return super.destroy(options)
        }
        await this.sequelize.transaction(transaction => super.destroy({ ...options, transaction }))
    }

    /**
     * Lo que se hace al confirmar el borrado del registro (p. ej. borrar su archivo del disco); por defecto, nada
     */
    async removed(): Promise<void> {
    }
}
