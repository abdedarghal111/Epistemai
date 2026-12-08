<!--
@component
El diálogo para elegir un documento que enlazar: carga los documentos que puede ver el usuario, menos el de current,
con un buscador, su tipo y su estado, y llama a onselect con el que se elige. Los de exclude se muestran sin poder
elegirlos. Habla con DOCUMENTS_API_URL (@see /src/lib/api/DocumentsApi.mts).

Uso:  {#if open}<DocumentPicker current={5} exclude={[3, 8]} onselect={document => link(document)} onclose={() => open = false} />{/if}
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { matches } from '@lib/Search.mts'
    import Alert from '@components/Alert.svelte'
    import Dialog from '@components/Dialog.svelte'
    import Icon from '@components/Icon.svelte'
    import StateBadge from '@components/StateBadge.svelte'
    import { DOCUMENTS_API_URL, type DocumentItem, type GETDocumentsType } from '@lib/api/DocumentsApi.mts'

    interface Props {
        // el id del documento que enlaza, que no sale en la lista
        current: number
        // los ids de los documentos que no se pueden elegir (p. ej. los ya enlazados)
        exclude?: number[]
        // lo que se hace al elegir un documento
        onselect: (document: DocumentItem) => void
        onclose: () => void
    }

    let { current, exclude = [], onselect, onclose }: Props = $props()

    let documents = $state<DocumentItem[]>([])
    let loading = $state(true)
    let error = $state('')
    let search = $state('')

    /** Los documentos que llevan lo buscado en su título, su resumen, su tipo o sus etiquetas. */
    const shown = $derived(search.trim() === ''
        ? documents
        : documents.filter(document => matches(search, [document.title, document.summary, document.type, ...document.tags])))

    onMount(async () => {
        try {
            documents = (await callApi<GETDocumentsType.server>(DOCUMENTS_API_URL)).documents.filter(document => document.id !== current)
        } catch (e) {
            error = (e as Error).message
        }
        loading = false
    })
</script>

<Dialog title="Enlazar un documento" {onclose}>
    <Alert message={error} />

    <label class="flex min-w-0 items-center gap-2 rounded-md border border-borde-fuerte bg-hoja px-3 focus-within:border-acento focus-within:ring-3 focus-within:ring-foco">
        <span class="text-apagado"><Icon name="search" size={18} /></span>
        <span class="sr-only">Buscar</span>
        <input class="min-h-11 min-w-0 grow bg-transparent text-[15px] outline-none placeholder:text-apagado md:min-h-10" type="search" enterkeyhint="search"
            placeholder="Buscar por título, resumen o etiqueta…" bind:value={search}>
    </label>

    {#if loading}
        <p class="py-6 text-center text-sm text-apagado">Cargando los documentos…</p>
    {:else}
        <ul class="flex flex-col rounded-sm border border-borde">
            {#each shown as document (document.id)}
                {@const added = exclude.includes(document.id)}
                <li class="border-b border-borde last:border-b-0">
                    <button type="button" class="flex min-h-11 w-full items-center gap-3 p-2.5 text-left enabled:hover:bg-papel disabled:opacity-60" disabled={added} onclick={() => onselect(document)}>
                        <span class="flex min-w-0 grow flex-col gap-1">
                            <span class="text-sm font-semibold break-words">{document.title}</span>
                            <span class="flex flex-wrap items-center gap-1.5">
                                <StateBadge state={document.state} hidden={document.hidden} />
                                <span class="text-[13px] break-words text-apagado">{document.type || 'Sin tipo'}</span>
                            </span>
                        </span>
                        {#if added}
                            <span class="pastilla shrink-0 bg-hueco text-apagado">Ya está</span>
                        {/if}
                    </button>
                </li>
            {:else}
                <li class="px-2.5 py-6 text-center text-sm text-apagado">{documents.length === 0 ? 'Todavía no hay documentos.' : `Nada coincide con «${search}».`}</li>
            {/each}
        </ul>
    {/if}
</Dialog>
