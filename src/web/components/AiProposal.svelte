<!--
@component
La cola de las propuestas de la IA (Claude) para revisarlas: la carga con AI_PROPOSAL_API_URL y la vuelve a cargar cada
pocos segundos; sin sesión, pide iniciarla (@see SignInForm). Muestra las propuestas de la cuenta de la sesión o las de
todos, en orden, cada una con quién la ha propuesto y lo que cambia (@see AiProposalChange), y deja aceptarlas o
rechazarlas una a una o aceptar todas las que se ven, en orden. Con ?id=… en la url, resalta esa propuesta (@see
/src/lib/api/AiApi.mts).

Uso:  <AiProposal client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import Alert from '@components/Alert.svelte'
    import SignInForm from '@components/SignInForm.svelte'
    import Segmented from '@components/Segmented.svelte'
    import AiProposalChange from '@components/AiProposalChange.svelte'
    import { AI_PROPOSAL_API_URL, type AiQueuedProposal, type GETAiProposalType, type POSTAiProposalType } from '@lib/api/AiApi.mts'

    /** Cada cuánto se vuelve a cargar la cola (ms). */
    const RELOAD_MS = 5000

    /** Las propuestas que se ven. */
    const FILTERS = [
        { id: 'mine', name: 'Mías' },
        { id: 'all', name: 'Todas' },
    ] as const

    // undefined: cargando
    let data = $state<GETAiProposalType.server>()
    let error = $state('')
    // el resultado de la última respuesta
    let done = $state('')
    let busy = $state(false)
    let filter = $state<'mine' | 'all'>('mine')
    // la propuesta resaltada (la de ?id=…)
    let highlighted = $state('')

    let proposals = $derived(data?.proposals ?? [])
    let visible = $derived(filter === 'mine' ? proposals.filter(proposal => proposal.mine) : proposals)
    let ready = $derived(visible.filter(proposal => proposal.summary !== null))
    let deleting = $derived(ready.filter(proposal => proposal.summary!.danger).length)
    let counts = $derived({ mine: proposals.filter(proposal => proposal.mine).length, all: proposals.length })

    onMount(() => {
        highlighted = new URLSearchParams(location.search).get('id') ?? ''
        load(true)
        let timer = setInterval(() => {
            if (!busy && data?.proposals !== null && document.visibilityState === 'visible') {
                load(false)
            }
        }, RELOAD_MS)
        return () => clearInterval(timer)
    })

    /**
     * Carga la cola y quién tiene la sesión iniciada
     *
     * @param first - Si es la primera carga (entonces, si la resaltada es de otro, se ven todas)
     */
    async function load(first: boolean) {
        try {
            data = await callApi<GETAiProposalType.server>(AI_PROPOSAL_API_URL)
            if (first && data.proposals?.some(proposal => proposal.id === highlighted && !proposal.mine)) {
                filter = 'all'
            }
        } catch (e) {
            error = (e as Error).message
        }
    }

    /**
     * Responde propuestas en orden y vuelve a cargar la cola
     *
     * @param list - Las propuestas
     * @param accept - Si se aceptan
     */
    async function answer(list: AiQueuedProposal[], accept: boolean) {
        busy = true
        error = ''
        done = ''
        try {
            let payload: POSTAiProposalType.client = { answers: list.map(proposal => ({ id: proposal.id, accept, hash: proposal.hash })) }
            done = (await callApi<POSTAiProposalType.server>(AI_PROPOSAL_API_URL, 'POST', payload)).message
        } catch (e) {
            error = (e as Error).message
        }
        await load(false)
        busy = false
    }

    /**
     * La hora a la que caduca, p. ej. «14:30»
     */
    function time(iso: string): string {
        return new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
    }
</script>

<div class="flex flex-col gap-1.5 text-center">
    <h1 class="text-[22px] font-extrabold tracking-[-0.01em] md:text-[26px]">Propuestas de Claude</h1>
    <p class="text-sm text-apagado">Los cambios que Claude quiere hacer y necesitan tu permiso. Deja esta página abierta: las nuevas aparecen solas.</p>
</div>

{#if data === undefined}
    {#if error === ''}
        <p class="text-center text-sm text-apagado">Cargando las propuestas…</p>
    {:else}
        <Alert message={error} />
    {/if}
{:else if data.proposals === null}
    <SignInForm onSignIn={() => load(true)} />
{:else}
    <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <Segmented label="Ver propuestas" options={[...FILTERS]} {counts} bind:value={filter} stretch class="md:w-64" />
            <p class="text-xs break-words text-apagado">Respondes como <strong class="text-apagado">{data.username}</strong></p>
        </div>

        {#if done !== ''}
            <p class="rounded-sm bg-acento-suave px-4 py-3 text-sm font-semibold break-words text-acento">{done}</p>
        {/if}
        <Alert message={error} />

        {#if visible.length === 0}
            <p class="rounded-sm bg-papel px-4 py-6 text-center text-sm text-apagado">
                {filter === 'mine' && proposals.length > 0 ? 'No hay propuestas tuyas pendientes; hay otras en «Todas».' : 'No hay propuestas pendientes.'}
            </p>
        {:else}
            {#if ready.length > 1}
                <div class="flex flex-col gap-1.5">
                    <button class="boton py-3.5 text-base font-bold disabled:cursor-wait" type="button" disabled={busy} onclick={() => answer(ready, true)}>
                        Aceptar todas ({ready.length})
                    </button>
                    <p class="text-center text-xs break-words text-apagado">
                        Se hacen en orden y se para en la primera que no se pueda.{deleting > 0 ? ` ${deleting} de ellas borran datos.` : ''}
                    </p>
                </div>
            {/if}

            <ol class="flex flex-col gap-3">
                {#each visible as proposal, index (proposal.id)}
                    <li class={['flex flex-col gap-3 rounded-lg border bg-hoja p-3 md:p-4', proposal.id === highlighted ? 'border-acento' : 'border-borde']}>
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="cifra text-sm font-bold text-apagado">{index + 1}.</span>
                            {#if proposal.mine}
                                <span class="pastilla bg-hueco text-apagado">Tuya</span>
                            {:else}
                                <span class="pastilla bg-acento-suave text-acento">La ha propuesto {proposal.proposer}</span>
                            {/if}
                            {#if proposal.summary?.danger}
                                <span class="pastilla bg-alerta-suave text-alerta">Borra</span>
                            {/if}
                            <span class="ml-auto text-xs text-apagado">Caduca a las {time(proposal.expiresAt)}</span>
                        </div>

                        <p class="text-[17px] font-bold break-words">{proposal.summary?.title ?? proposal.title}</p>

                        {#if proposal.summary === null}
                            <Alert message={proposal.error} />
                        {:else}
                            {#each proposal.summary.changes as change (change.field)}
                                <AiProposalChange {change} />
                            {/each}
                            {#if proposal.summary.warning !== undefined}
                                <p class="rounded-sm bg-alerta-suave px-3 py-2.5 text-sm font-semibold break-words text-alerta">{proposal.summary.warning}</p>
                            {/if}
                            {#if proposal.summary.note !== ''}
                                <p class="rounded-sm bg-info-suave px-3 py-2.5 text-sm break-words text-info">{proposal.summary.note}</p>
                            {/if}
                        {/if}

                        <div class="flex flex-col-reverse gap-2 md:flex-row md:justify-end">
                            <button class="boton-secundario" type="button" disabled={busy} onclick={() => answer([proposal], false)}>
                                {proposal.summary === null ? 'Quitar de la cola' : 'Rechazar'}
                            </button>
                            {#if proposal.summary !== null}
                                <button
                                    class={proposal.summary.danger
                                        ? 'min-h-11 rounded-md bg-alerta-suave px-4 py-2.5 text-sm font-semibold text-alerta hover:brightness-95 disabled:cursor-wait disabled:opacity-60 md:min-h-0'
                                        : 'boton disabled:cursor-wait'}
                                    type="button"
                                    disabled={busy}
                                    onclick={() => answer([proposal], true)}
                                >{proposal.summary.danger ? 'Aceptar y borrar' : 'Aceptar'}</button>
                            {/if}
                        </div>
                    </li>
                {/each}
            </ol>
        {/if}
    </div>
{/if}
