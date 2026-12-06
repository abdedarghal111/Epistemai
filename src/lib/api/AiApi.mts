/**
 * Las rutas del conector de la IA (el servidor MCP y su autorización OAuth, @see /src/server/ai/AiAuth.server.mts) y
 * los tipos de las APIs de su página de aprobar el acceso (@see /src/web/routes/api/oauth/route.server.mts) y de la
 * cola de las propuestas de la IA (@see /src/web/routes/api/proposal/route.server.mts).
 */

/** El servidor MCP: la url que se da a Claude al añadir el conector. */
export const AI_MCP_URL = '/mcp'

/** La página en la que el usuario aprueba el acceso de la IA (authorization_endpoint). */
export const AI_AUTHORIZE_URL = '/oauth'

/** La API de la página de aprobar. */
export const AI_AUTHORIZE_API_URL = '/api/oauth'

/** El punto de los tokens (token_endpoint). */
export const AI_TOKEN_URL = '/oauth/token'

/** Los metadatos del servidor MCP como recurso protegido (RFC 9728). */
export const AI_RESOURCE_METADATA_URL = `/.well-known/oauth-protected-resource${AI_MCP_URL}`

/** Los metadatos del servidor de autorización (RFC 8414). */
export const AI_SERVER_METADATA_URL = '/.well-known/oauth-authorization-server'

/** Los días que dura como mucho una autorización del conector. */
export const AI_GRANT_DAYS = 30

/** La página de la cola de las propuestas de la IA, en la que se aceptan o se rechazan (con ?id=… resalta una). */
export const AI_PROPOSAL_URL = '/proposal'

/** La API de la página de las propuestas. */
export const AI_PROPOSAL_API_URL = '/api/proposal'

/**
 * POST AI_UPLOAD_API_URL?id=…: sube a la biblioteca, en nombre del usuario y con el nombre que pidió la IA, el
 * archivo del cuerpo (con Content-Type: application/octet-stream), por un enlace de un solo uso que la IA crea con una
 * herramienta. Responde el archivo guardado (o el que ya estaba en la biblioteca, si el usuario lo puede ver).
 */
export const AI_UPLOAD_API_URL = '/api/upload'

/** Lo que responde POST AI_UPLOAD_API_URL. */
export interface AiUploadResult {
    id: number
    name: string
    type: string
    bytes: number
    // si ya estaba en la biblioteca (entonces es el que había, con su nombre)
    repeated: boolean
}

/** Un archivo que sale en una propuesta, para enseñarlo. */
export interface AiProposalFile {
    id: number
    name: string
    type: string
}

/** Lo que le pasa a un elemento de una lista en una propuesta. */
export type AiProposalItemStatus = 'added' | 'removed' | 'changed' | 'moved' | 'same'

/** Un elemento de una lista que cambia una propuesta, con su texto de ahora y el propuesto ('' si no está). */
export interface AiProposalItem {
    status: AiProposalItemStatus
    before: string
    after: string
    // el archivo del elemento, si es uno
    file?: AiProposalFile
}

/** Un campo que cambia una propuesta, con su valor de ahora y el propuesto. */
export interface AiProposalChange {
    field: string
    before: string
    after: string
    // en las listas: cada elemento, en el orden nuevo, y al final los que se quitan
    items?: AiProposalItem[]
}

/** Lo que hace una propuesta de la IA, para que el usuario lo revise. */
export interface AiProposalSummary {
    // lo que hace, en una frase (p. ej. «Borrar la tarea "Lijar"»)
    title: string
    // los campos que cambia (vacío si borra)
    changes: AiProposalChange[]
    // lo que pasa además con lo que depende de ello ('' si nada)
    note: string
    // si borra algo
    danger: boolean
    // un aviso de lo que se pierde (p. ej. un texto largo que se acorta), si lo hay
    warning?: string
}

/** GET AI_AUTHORIZE_API_URL?…: comprueba la petición de autorización (la query de la página) y dice quién aprueba. */
export namespace GETAiAuthorizeType {
    export interface server {
        // el usuario con la sesión iniciada (null: sin sesión)
        username: string | null
    }
}

/** POST AI_AUTHORIZE_API_URL?…: permite o deniega el acceso de la IA y devuelve la url a la que volver. */
export namespace POSTAiAuthorizeType {
    export interface client {
        allow: boolean
    }
    export interface server {
        url: string
    }
}

/** Una propuesta de la cola, con lo que hace con los datos de ahora. */
export interface AiQueuedProposal {
    id: string
    // lo que hace, como se propuso
    title: string
    // el usuario con cuya cuenta la ha propuesto la IA
    proposer: string
    // si la ha propuesto la cuenta de la sesión
    mine: boolean
    expiresAt: string
    // lo que hace con los datos de ahora (null si ya no se puede hacer)
    summary: AiProposalSummary | null
    // la huella de los cambios del resumen ('' si ya no se puede hacer)
    hash: string
    // por qué ya no se puede hacer ('' si se puede)
    error: string
}

/** Las respuestas que se pueden enviar a la vez (aceptar todo). */
export const MAX_PROPOSAL_ANSWERS = 100

/**
 * GET AI_PROPOSAL_API_URL: quién tiene la sesión iniciada y la cola de las propuestas sin responder de todos los
 * usuarios, en el orden en que se hicieron.
 */
export namespace GETAiProposalType {
    export interface server {
        // el usuario con la sesión iniciada (null: sin sesión)
        username: string | null
        // null: sin sesión
        proposals: AiQueuedProposal[] | null
    }
}

/**
 * POST AI_PROPOSAL_API_URL: acepta (hace el cambio) o rechaza propuestas de la IA, en orden, y para en la primera que
 * no se puede. Para aceptar una, lleva la huella de los cambios que vio el usuario, que tiene que seguir siendo la de
 * los datos de ahora.
 */
export namespace POSTAiProposalType {
    export interface client {
        answers: { id: string, accept: boolean, hash?: string }[]
    }
    export interface server {
        message: string
    }
}
