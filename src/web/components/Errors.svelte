<!--
@component
La página de los errores (solo admin), con dos paneles que se eligen arriba, cada uno con cuántos tiene sin ver:
- Servidor: el registro de errores del servidor, cada error con dónde y cuándo pasó, su mensaje, la petición en la que
  pasó y su traza desplegable, primero los que no están vistos, con su casilla de visto. Habla con ERRORS_API_URL
  (@see /src/lib/api/ErrorsApi.mts).
- Entradas: los intentos fallidos de entrar al portal (@see LoginAttempts.svelte).
Avisa a la cuenta de la cabecera de cuántos errores y bloqueos quedan sin ver con el evento `unseen-errors` (@see
Account.svelte).

Uso:  <Errors client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import Alert from '@components/Alert.svelte'
    import PageHeader from '@components/PageHeader.svelte'
    import Segmented from '@components/Segmented.svelte'
    import LoginAttempts from '@components/LoginAttempts.svelte'
    import { ERRORS_API_URL, type ErrorEntry, type GETErrorsType, type PATCHErrorsType } from '@lib/api/ErrorsApi.mts'

    /** Los paneles de la página. */
    const PANELS = [
        { id: 'servidor', name: 'Servidor' },
        { id: 'entradas', name: 'Entradas' },
    ] as const

    let panel = $state<typeof PANELS[number]['id']>('servidor')
    let errors = $state<ErrorEntry[]>([])
    let total = $state(0)
    let unseen = $state(0)
    // los bloqueos de entrada sin ver (@see LoginAttempts.svelte)
    let unseenBlocks = $state(0)
    let loading = $state(true)
    let error = $state('')
    // los ids de los errores que se están marcando
    let saving = $state<number[]>([])

    onMount(async () => {
        try {
            let data = await callApi<GETErrorsType.server>(ERRORS_API_URL)
            errors = data.errors
            total = data.total
            setUnseen(data.unseen)
        } catch (e) {
            error = (e as Error).message
        }
        loading = false
    })

    /**
     * Guarda cuántos errores quedan sin ver y se lo dice a la cuenta de la cabecera, sumados a los bloqueos sin ver
     */
    function setUnseen(count: number) {
        unseen = count
        window.dispatchEvent(new CustomEvent('unseen-errors', { detail: count + unseenBlocks }))
    }

    /**
     * Guarda cuántos bloqueos de entrada quedan sin ver y se lo dice a la cuenta de la cabecera, sumados a los errores
     */
    function setUnseenBlocks(count: number) {
        unseenBlocks = count
        window.dispatchEvent(new CustomEvent('unseen-errors', { detail: unseen + count }))
    }

    /**
     * Marca un error como visto o sin ver
     */
    async function mark(entry: ErrorEntry, seen: boolean) {
        saving = [...saving, entry.id]
        error = ''
        try {
            let payload: PATCHErrorsType.client = { id: entry.id, seen }
            let data = await callApi<PATCHErrorsType.server>(ERRORS_API_URL, 'PATCH', payload)
            errors = errors.map(item => item.id === entry.id ? data.error : item)
            setUnseen(data.unseen)
        } catch (e) {
            error = (e as Error).message
        }
        saving = saving.filter(id => id !== entry.id)
    }

    /**
     * Un momento con la fecha y la hora, p. ej. «5 dic 2026, 14:30:05»
     */
    function moment(iso: string): string {
        return new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }
</script>

<PageHeader title="Errores" subtitle="Lo que ha fallado en el servidor y quién ha intentado entrar. Márcalo como visto cuando lo hayas revisado.">
    <Segmented label="Panel" options={[...PANELS]} counts={{ servidor: unseen, entradas: unseenBlocks }} alertCounts bind:value={panel} stretch class="w-full md:w-auto" />
</PageHeader>

<div class={['flex-col gap-2.5', panel === 'entradas' ? 'flex' : 'hidden']}>
    <LoginAttempts onunseen={setUnseenBlocks} />
</div>

<div class={['flex-col gap-2.5', panel === 'servidor' ? 'flex' : 'hidden']}>
    <Alert message={error} />

    {#if loading}
        <p class="text-sm text-apagado">Cargando los errores…</p>
    {:else if errors.length === 0 && error === ''}
        <p class="tarjeta px-4 py-6 text-center text-sm text-apagado">No hay ningún error apuntado.</p>
    {:else}
        <ul class="flex flex-col gap-2.5">
            {#each errors as entry (entry.id)}
                <li class={['flex min-w-0 gap-2 tarjeta p-2.5 md:gap-3', entry.seenAt === null && 'border-alerta/40']}>
                    <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-papel">
                        <input type="checkbox" class="size-5 cursor-pointer accent-acento" checked={entry.seenAt !== null} disabled={saving.includes(entry.id)}
                            aria-label="Visto" onchange={(event) => mark(entry, event.currentTarget.checked)}>
                    </label>
                    <div class="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span class="pastilla bg-hueco text-apagado">{entry.source}</span>
                            {#if entry.seenAt === null}
                                <span class="pastilla bg-alerta-suave text-alerta">Sin ver</span>
                            {:else}
                                <span class="pastilla bg-acento-suave text-acento">Visto el {moment(entry.seenAt)}</span>
                            {/if}
                            <time class="text-[13px] text-apagado tabular-nums" datetime={entry.createdAt}>{moment(entry.createdAt)}</time>
                        </div>
                        <p class="font-semibold break-words whitespace-pre-wrap">{entry.message || entry.name}</p>
                        <p class="text-[13px] break-words text-apagado">
                            {entry.context === '' ? entry.name : `${entry.name} · ${entry.context}`}
                        </p>
                        {#if entry.stack !== ''}
                            <details>
                                <summary class="toque w-fit cursor-pointer text-sm font-semibold text-acento">Ver la traza</summary>
                                <pre class="mt-2 max-h-80 overflow-auto rounded-sm bg-papel p-2.5 text-xs">{entry.stack}</pre>
                            </details>
                        {/if}
                        {#if entry.details !== ''}
                            <details>
                                <summary class="toque w-fit cursor-pointer text-sm font-semibold text-acento">Ver la causa y los datos</summary>
                                <pre class="mt-2 max-h-80 overflow-auto rounded-sm bg-papel p-2.5 text-xs">{entry.details}</pre>
                            </details>
                        {/if}
                    </div>
                </li>
            {/each}
        </ul>
        {#if total > errors.length}
            <p class="text-[13px] text-apagado">Se muestran {errors.length} de {total}: los que no están vistos y los más recientes.</p>
        {/if}
    {/if}
</div>
