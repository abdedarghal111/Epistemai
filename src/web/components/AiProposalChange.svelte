<!--
@component
Un campo que cambia una propuesta de la IA (@see AiProposalChange en /src/lib/api/AiApi.mts): en las listas, cada
elemento con lo que le pasa (añadido, quitado, cambiado, movido o igual) y la vista previa de su archivo, si es una
imagen; en los textos largos, las palabras que se quitan y las que se añaden; y en los demás, el valor de ahora y el
nuevo.

Uso:  <AiProposalChange {change} />
-->
<script lang="ts">
    import { textDiff } from '@lib/TextDiff.mts'
    import { FILE_DOWNLOAD_API_URL, INLINE_TYPES } from '@lib/api/FilesApi.mts'
    import type { AiProposalChange, AiProposalItemStatus } from '@lib/api/AiApi.mts'

    interface Props {
        change: AiProposalChange
    }

    let { change }: Props = $props()

    /** El nombre y los colores de lo que le pasa a cada elemento de una lista. */
    const STATUS: Record<AiProposalItemStatus, { name: string, color: string }> = {
        added: { name: 'Se añade', color: 'bg-acento-suave text-acento' },
        removed: { name: 'Se quita', color: 'bg-alerta-suave text-alerta' },
        changed: { name: 'Cambia', color: 'bg-acento-suave text-acento' },
        moved: { name: 'Se mueve', color: 'bg-info-suave text-info' },
        same: { name: 'Igual', color: 'bg-hueco text-apagado' },
    }

    // los textos que se comparan palabra a palabra: los largos o de varias líneas, si hay texto antes y después
    let long = $derived(change.items === undefined && change.before !== '' && change.after !== ''
        && (change.before.length > 60 || change.after.length > 60 || change.before.includes('\n') || change.after.includes('\n')))
</script>

<div class="flex flex-col gap-1.5 rounded-sm bg-papel px-3 py-2.5 text-sm">
    <span class="etiqueta">{change.field}</span>

    {#if change.items !== undefined}
        <ul class="flex flex-col gap-1.5">
            {#each change.items as item, index (index)}
                <li class={['flex items-center gap-2.5 rounded-sm bg-hoja px-2 py-1.5', item.status === 'same' && 'opacity-70']}>
                    {#if item.file !== undefined}
                        {#if (INLINE_TYPES as readonly string[]).includes(item.file.type)}
                            <a class="shrink-0" href="{FILE_DOWNLOAD_API_URL}?id={item.file.id}" target="_blank" rel="noopener" aria-label="Ver {item.file.name}">
                                <img class={['size-16 rounded-sm border border-borde bg-hueco object-cover md:size-20', item.status === 'removed' && 'grayscale']}
                                    src="{FILE_DOWNLOAD_API_URL}?id={item.file.id}" alt="" loading="lazy">
                            </a>
                        {:else}
                            <a class="toque shrink-0 text-xs font-semibold text-acento hover:underline" href="{FILE_DOWNLOAD_API_URL}?id={item.file.id}" target="_blank" rel="noopener">Abrir</a>
                        {/if}
                    {/if}
                    <div class="flex min-w-0 grow flex-col gap-1">
                        <span class={['pastilla self-start', STATUS[item.status].color]}>{STATUS[item.status].name}</span>
                        {#if item.status === 'removed'}
                            <p class="break-words text-alerta line-through">{item.before}</p>
                        {:else if item.status === 'changed' || item.status === 'moved'}
                            <p class="break-words text-apagado line-through">{item.before}</p>
                            <p class="break-words text-tinta">{item.after}</p>
                        {:else}
                            <p class="break-words text-tinta">{item.after}</p>
                        {/if}
                    </div>
                </li>
            {/each}
        </ul>
    {:else if long}
        <p class="max-h-72 overflow-y-auto break-words whitespace-pre-wrap text-tinta">{#each textDiff(change.before, change.after) as part, index (index)}{#if part.kind === 'removed'}<del class="rounded-xs bg-alerta-suave text-alerta">{part.text}</del>{:else if part.kind === 'added'}<ins class="rounded-xs bg-acento-suave text-acento no-underline">{part.text}</ins>{:else}{part.text}{/if}{/each}</p>
        <p class="text-xs text-apagado">En rojo y tachado lo que se quita; en verde lo que se añade.</p>
    {:else}
        <p class="max-h-40 overflow-y-auto break-words whitespace-pre-wrap text-apagado"><span class="font-semibold">Ahora:</span> {change.before || 'vacío'}</p>
        <p class="max-h-60 overflow-y-auto break-words whitespace-pre-wrap text-tinta"><span class="font-semibold text-acento">Nuevo:</span> {change.after || 'vacío'}</p>
    {/if}
</div>
