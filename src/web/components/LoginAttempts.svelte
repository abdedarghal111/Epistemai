<!--
@component
Los intentos fallidos de entrar al portal (solo admin), en su panel de la página de los errores: las cifras de hoy y
de los últimos CHART_DAYS días, la gráfica de los intentos fallidos de cada día y los bloqueos de las IP que fallaron
demasiadas veces, con los usuarios que probaron (en rojo los que existen) y la casilla de visto de cada uno, primero
los que no están vistos. Habla con LOGIN_ATTEMPTS_API_URL (@see /src/lib/api/LoginAttemptsApi.mts) y avisa con
onunseen de cuántos bloqueos quedan sin ver.

Uso:  <LoginAttempts onunseen={(count) => …} />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import Alert from '@components/Alert.svelte'
    import {
        CHART_DAYS,
        LOGIN_ATTEMPTS_API_URL,
        type GETLoginAttemptsType,
        type LoginBlockEntry,
        type LoginDayEntry,
        type PATCHLoginAttemptsType,
    } from '@lib/api/LoginAttemptsApi.mts'

    interface Props {
        // cuántos bloqueos quedan sin ver, cada vez que cambia
        onunseen: (count: number) => void
    }

    let { onunseen }: Props = $props()

    let days = $state<LoginDayEntry[]>([])
    let blocks = $state<LoginBlockEntry[]>([])
    let total = $state(0)
    let loading = $state(true)
    let error = $state('')
    // los ids de los bloqueos que se están marcando
    let saving = $state<number[]>([])

    // los intentos fallidos de cada día (con los rechazados por venir de una IP bloqueada)
    let attempts = $derived(days.map(day => day.fails + day.rejected))
    let highest = $derived(Math.max(1, ...attempts))
    let today = $derived(attempts.at(-1) ?? 0)
    let inPeriod = $derived(attempts.reduce((sum, count) => sum + count, 0))

    onMount(async () => {
        try {
            let data = await callApi<GETLoginAttemptsType.server>(LOGIN_ATTEMPTS_API_URL)
            days = data.days
            blocks = data.blocks
            total = data.total
            onunseen(data.unseen)
        } catch (e) {
            error = (e as Error).message
        }
        loading = false
    })

    /**
     * Marca un bloqueo como visto o sin ver
     */
    async function mark(block: LoginBlockEntry, seen: boolean) {
        saving = [...saving, block.id]
        error = ''
        try {
            let payload: PATCHLoginAttemptsType.client = { id: block.id, seen }
            let data = await callApi<PATCHLoginAttemptsType.server>(LOGIN_ATTEMPTS_API_URL, 'PATCH', payload)
            blocks = blocks.map(item => item.id === block.id ? data.block : item)
            onunseen(data.unseen)
        } catch (e) {
            error = (e as Error).message
        }
        saving = saving.filter(id => id !== block.id)
    }

    /**
     * Un momento con la fecha y la hora, p. ej. «5 dic 2026, 14:30:05»
     */
    function moment(iso: string): string {
        return new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }

    /**
     * Un día de la gráfica, p. ej. «7 dic»
     */
    function dayName(day: string): string {
        return new Date(`${day}T12:00:00`).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })
    }

    /**
     * Una cantidad con los miles separados, p. ej. «1.234»
     */
    function amount(count: number): string {
        return count.toLocaleString('es-ES')
    }
</script>

<div class="flex flex-col gap-2.5">
    <Alert message={error} />

    {#if loading}
        <p class="text-sm text-apagado">Cargando los intentos…</p>
    {:else if error === ''}
        <section class="flex flex-col gap-3 tarjeta p-3 md:p-4" aria-label="Intentos fallidos">
            <div class="grid grid-cols-3 gap-2">
                <div class="flex min-w-0 flex-col gap-0.5 rounded-sm bg-papel p-2.5">
                    <span class="etiqueta">Hoy</span>
                    <span class={['font-mono text-lg tabular-nums', today > 0 && 'text-alerta']}>{amount(today)}</span>
                </div>
                <div class="flex min-w-0 flex-col gap-0.5 rounded-sm bg-papel p-2.5">
                    <span class="etiqueta">{CHART_DAYS} días</span>
                    <span class="font-mono text-lg tabular-nums">{amount(inPeriod)}</span>
                </div>
                <div class="flex min-w-0 flex-col gap-0.5 rounded-sm bg-papel p-2.5">
                    <span class="etiqueta">Bloqueos</span>
                    <span class="font-mono text-lg tabular-nums">{amount(total)}</span>
                </div>
            </div>

            <figure class="flex flex-col gap-1.5">
                <figcaption class="text-[13px] text-apagado">Intentos fallidos de cada día, con los rechazados por venir de una IP bloqueada</figcaption>
                <ol class="flex h-36 items-end gap-0.5 border-b border-borde pt-4 md:gap-1">
                    {#each days as day, index (day.day)}
                        <li class="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-0.5" aria-label={`${dayName(day.day)}: ${attempts[index]} intentos fallidos`}>
                            {#if attempts[index]! > 0}
                                <span class="font-mono text-[10px] leading-none whitespace-nowrap text-tinta tabular-nums md:text-[11px]">{attempts[index]}</span>
                            {/if}
                            <span class="w-full max-w-8 rounded-t-sm bg-alerta" style:height={`${(attempts[index]! / highest) * 100}%`}></span>
                        </li>
                    {/each}
                </ol>
                <ol class="flex gap-0.5 md:gap-1" aria-hidden="true">
                    {#each days as day, index (day.day)}
                        <li class={['min-w-0 flex-1 text-center font-mono text-[10px] leading-tight md:text-[11px]', index === days.length - 1 ? 'font-bold text-tinta' : 'text-apagado']}>
                            {day.day.slice(8).replace(/^0/, '')}
                        </li>
                    {/each}
                </ol>
            </figure>
        </section>

        {#if blocks.length === 0}
            <p class="tarjeta px-4 py-6 text-center text-sm text-apagado">Ninguna IP se ha bloqueado todavía.</p>
        {:else}
            <ul class="flex flex-col gap-2.5">
                {#each blocks as block (block.id)}
                    <li class={['flex min-w-0 gap-2 tarjeta p-2.5 md:gap-3', block.seenAt === null && 'border-alerta/40']}>
                        <label class="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-md hover:bg-papel">
                            <input type="checkbox" class="size-5 cursor-pointer accent-acento" checked={block.seenAt !== null} disabled={saving.includes(block.id)}
                                aria-label="Visto" onchange={(event) => mark(block, event.currentTarget.checked)}>
                        </label>
                        <div class="flex min-w-0 flex-1 flex-col gap-1.5 py-1">
                            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                                {#if block.seenAt === null}
                                    <span class="pastilla bg-alerta-suave text-alerta">Sin ver</span>
                                {:else}
                                    <span class="pastilla bg-acento-suave text-acento">Visto el {moment(block.seenAt)}</span>
                                {/if}
                                <time class="text-[13px] text-apagado tabular-nums" datetime={block.createdAt}>{moment(block.createdAt)}</time>
                            </div>
                            <p class="font-semibold break-words">
                                <span class="font-mono">{block.ip}</span> bloqueada tras {block.fails} intentos fallidos
                            </p>
                            <ul class="flex flex-wrap gap-1.5" aria-label="Usuarios probados">
                                {#each block.usernames as tried (tried.username)}
                                    <li class={['max-w-full rounded-full px-2.5 py-0.5 text-xs font-semibold break-all', tried.exists ? 'bg-alerta-suave text-alerta' : 'bg-hueco text-apagado']}>
                                        {tried.exists ? `${tried.username} · existe` : tried.username}
                                    </li>
                                {/each}
                            </ul>
                        </div>
                    </li>
                {/each}
            </ul>
            {#if total > blocks.length}
                <p class="text-[13px] text-apagado">Se muestran {blocks.length} de {total}: los que no están vistos y los más recientes.</p>
            {/if}
        {/if}
    {/if}
</div>
