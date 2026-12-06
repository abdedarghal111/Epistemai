/**
 * Controlador de una ruta de la API: responde JSON o un archivo del disco, y lee los ids de la petición
 * (@see Controller). Cada controlador de la API hereda de esta clase y sobrescribe los métodos HTTP que atiende.
 */
import type { Model, ModelStatic } from 'sequelize'
import { Controller, type ControllerResponse } from '@server/http/Controller.server.mjs'
import { id } from '@lib/Fields.mjs'

export type { ControllerResponse }

export class ApiController extends Controller {
    /**
     * El id que viene en el cuerpo de la petición ({ id })
     *
     * @returns El id, o null si no es un entero positivo
     */
    bodyId(): number | null {
        return ApiController.validId((this.request.body as { id?: unknown } | undefined)?.id)
    }

    /**
     * Un id que viene en la url de la petición (?id=...)
     *
     * @param name - El nombre del parámetro
     * @returns El id, o null si no es un entero positivo
     */
    queryId(name = 'id'): number | null {
        return ApiController.validId(Number(this.request.req.query[name]))
    }

    /**
     * Un id válido: un entero positivo
     *
     * @returns El id, o null si no lo es
     */
    static validId(value: unknown): number | null {
        return id(value) ? value : null
    }

    /**
     * Busca un registro por su id
     *
     * @param model - El modelo
     * @param id - El id (null: ninguno)
     * @returns El registro, o null si no hay id o no existe
     */
    static async findById<M extends Model>(model: ModelStatic<M>, id: number | null): Promise<M | null> {
        return id === null ? null : model.findByPk(id)
    }

    /**
     * Respuesta JSON
     *
     * @param status - El estado HTTP
     * @param data - Los datos
     */
    json(status: number, data: unknown): ControllerResponse {
        return { kind: 'json', status, data }
    }

    /**
     * Respuesta JSON con un mensaje ({ message })
     *
     * @param status - El estado HTTP
     * @param message - El mensaje
     */
    message(status: number, message: string): ControllerResponse {
        return this.json(status, { message })
    }

    /**
     * Un archivo del disco: se descarga con su nombre o, si lleva tipo, se muestra en la página con ese Content-Type
     *
     * @param path - La ruta del archivo
     * @param name - El nombre con el que se descarga
     * @param type - El Content-Type con el que se muestra (nada: se descarga)
     */
    file(path: string, name: string, type?: string): ControllerResponse {
        return { kind: 'file', path, name, type }
    }
}
