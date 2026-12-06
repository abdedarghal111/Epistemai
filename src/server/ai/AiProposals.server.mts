/**
 * La cola de las propuestas de la IA: los cambios que borran o sobrescriben datos, que la IA no hace sino que propone,
 * y que cualquier usuario con la sesión iniciada acepta o rechaza, en su nombre, en la página de AI_PROPOSAL_URL (@see
 * /src/lib/api/AiApi.mts). Se guardan solo en memoria, en el orden en que se hacen, cada una con un id aleatorio y el
 * objeto que cambia; caducan a los PROPOSAL_MS y se responden una sola vez. Las respondidas y las caducadas se guardan
 * un tiempo (ANSWERED_MS) para que la IA sepa cómo han acabado.
 */
import { randomBytes } from 'crypto'

/** Una propuesta: la herramienta que la IA quiere usar, con sus datos, en nombre de un usuario. */
export interface AiProposal {
    userId: number
    // el nombre del usuario
    username: string
    tool: string
    args: Record<string, unknown>
    // lo que hace, cuando se propuso
    title: string
    // el objeto que cambia (p. ej. «tarea:5»)
    target: string
    expiresAt: number
}

/** Cómo acaba una propuesta. */
export type AiProposalEnd = 'aceptada' | 'rechazada' | 'fallida' | 'caducada'

/** Una propuesta que ya no está en la cola, con cómo ha acabado. */
export interface AiEndedProposal {
    userId: number
    username: string
    tool: string
    title: string
    end: AiProposalEnd
    // quien la ha respondido ('' si ha caducado)
    by: string
    // el motivo, si ha fallado ('' si no)
    message: string
    at: number
}

export class AiProposals {
    /** Cuánto dura una propuesta sin responder (15 minutos). */
    static readonly PROPOSAL_MS = 15 * 60 * 1000

    /** Las propuestas sin responder que puede tener a la vez un usuario. */
    static readonly MAX_PER_USER = 20

    /** Cuánto se guarda cómo ha acabado una propuesta (1 hora). */
    static readonly ANSWERED_MS = 60 * 60 * 1000

    /** Las propuestas acabadas que se guardan como mucho. */
    static readonly MAX_ENDED = 50

    /** Las propuestas sin responder, por su id, en el orden en que se hicieron. */
    static readonly proposals = new Map<string, AiProposal>()

    /** Las propuestas acabadas, de la más antigua a la más reciente. */
    static readonly ended: AiEndedProposal[] = []

    /**
     * Guarda una propuesta nueva al final de la cola
     *
     * @param proposal - La propuesta, sin su caducidad
     * @returns El id de la propuesta, o null si el usuario ya tiene MAX_PER_USER sin responder
     */
    static create(proposal: Omit<AiProposal, 'expiresAt'>): string | null {
        AiProposals.cleanup()
        let pending = [...AiProposals.proposals.values()].filter(other => other.userId === proposal.userId).length
        if (pending >= AiProposals.MAX_PER_USER) {
            return null
        }
        let id = randomBytes(32).toString('base64url')
        AiProposals.proposals.set(id, { ...proposal, expiresAt: Date.now() + AiProposals.PROPOSAL_MS })
        return id
    }

    /**
     * Una propuesta sin responder
     *
     * @param id - El id de la propuesta
     * @returns La propuesta, o null si no existe o ha caducado
     */
    static find(id: unknown): AiProposal | null {
        let proposal = typeof id === 'string' ? AiProposals.proposals.get(id) : undefined
        if (proposal === undefined || proposal.expiresAt <= Date.now()) {
            return null
        }
        return proposal
    }

    /**
     * Las propuestas sin responder, en orden
     *
     * @returns Cada una con su id
     */
    static pending(): [string, AiProposal][] {
        AiProposals.cleanup()
        return [...AiProposals.proposals.entries()]
    }

    /**
     * La primera propuesta sin responder de otro usuario sobre un objeto
     *
     * @param target - El objeto (p. ej. «tarea:5»)
     * @param userId - El usuario que no cuenta
     * @returns La propuesta, o null si no hay
     */
    static blocking(target: string, userId: number): AiProposal | null {
        return AiProposals.pending().map(([, proposal]) => proposal).find(proposal => proposal.target === target && proposal.userId !== userId) ?? null
    }

    /**
     * Saca una propuesta sin responder, que deja de existir
     *
     * @param id - El id de la propuesta
     * @returns La propuesta, o null si no existe o ha caducado
     */
    static take(id: unknown): AiProposal | null {
        let proposal = AiProposals.find(id)
        if (proposal !== null) {
            AiProposals.proposals.delete(id as string)
        }
        return proposal
    }

    /**
     * Apunta cómo ha acabado una propuesta
     *
     * @param proposal - La propuesta
     * @param end - Cómo ha acabado
     * @param by - Quien la ha respondido ('' si ha caducado)
     * @param message - El motivo, si ha fallado
     */
    static end(proposal: AiProposal, end: AiProposalEnd, by: string, message = '') {
        AiProposals.ended.push({ userId: proposal.userId, username: proposal.username, tool: proposal.tool, title: proposal.title, end, by, message, at: Date.now() })
        let old = Date.now() - AiProposals.ANSWERED_MS
        while (AiProposals.ended.length > AiProposals.MAX_ENDED || (AiProposals.ended.length > 0 && AiProposals.ended[0]!.at <= old)) {
            AiProposals.ended.shift()
        }
    }

    /**
     * Borra las propuestas sin responder de un usuario
     *
     * @param userId - El id del usuario
     */
    static endUserProposals(userId: number) {
        for (const [id, proposal] of AiProposals.proposals) {
            if (proposal.userId === userId) {
                AiProposals.proposals.delete(id)
            }
        }
    }

    /**
     * Saca de la cola las propuestas caducadas y las apunta como caducadas
     */
    static cleanup() {
        let now = Date.now()
        for (const [id, proposal] of AiProposals.proposals) {
            if (proposal.expiresAt <= now) {
                AiProposals.proposals.delete(id)
                AiProposals.end(proposal, 'caducada', '')
            }
        }
    }
}
