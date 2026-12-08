<!--
@component
El diálogo del historial de un documento, para la administración: carga sus versiones, de la última a la primera, con
quién y cuándo las hizo (y cuál recupera, si es una recuperada), enseña la elegida con su texto en Markdown y la
recupera como una versión nueva, sin tocar las demás. Llama a onrestore con el documento recuperado. Habla con
DOCUMENT_VERSIONS_API_URL (@see /src/lib/api/DocumentsApi.mts).

Uso:  {#if open}<DocumentHistory {document} onrestore={restored => document = restored} onclose={() => open = false} />{/if}
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { confirmAction } from '@src/web/confirm.client.mts'
    import Alert from '@components/Alert.svelte'
    import Dialog from '@components/Dialog.svelte'
    import Markdown from '@components/Markdown.svelte'
    import StateBadge from '@components/StateBadge.svelte'
    import {
        DOCUMENT_VERSIONS_API_URL,
        type DocumentVersion,
        type FullDocument,
        type GETDocumentVersionsType,
        type POSTDocumentVersionsType,
    } from '@lib/api/DocumentsApi.mts'

    interface Props {
        document: FullDocument
        onrestore: (document: FullDocument) => void
        onclose: () => void
    }

    let { document, onrestore, onclose }: Props = $props()

    let versions = $state<DocumentVersion[] | null>(null)
    let error = $state('')
    let saving = $state(false)
    // la versión que se está viendo
    let selected = $state<DocumentVersion | null>(null)

    onMount(load)

    /**
     * Carga las versiones del documento
     */
    async function load() {
        try {
            let data = await callApi<GETDocumentVersionsType.server>(`${DOCUMENT_VERSIONS_API_URL}?documentId=${document.id}`)
            versions = data.versions
        } catch (e) {
            error = (e as Error).message
        }
    }

    /**
     * El momento de una versión, con la fecha y la hora
     */
    function moment(iso: string): string {
        return new Date(iso).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })
    }

    /**
     * Recupera la versión elegida como una nueva, tras confirmarlo
     */
    async function restore() {
        if (selected === null || !await confirmAction(`¿Recuperar la versión ${selected.number}?`, `Se guarda como la versión ${document.version + 1}, con su título, su resumen, sus etiquetas, su tipo, su estado y su texto. Las demás versiones no cambian.`, 'Recuperar versión')) {
            return
        }
        saving = true
        error = ''
        try {
            let payload: POSTDocumentVersionsType.client = { documentId: document.id, number: selected.number }
            let restored = await callApi<POSTDocumentVersionsType.server>(DOCUMENT_VERSIONS_API_URL, 'POST', payload)
            onrestore(restored)
            selected = null
            await load()
        } catch (e) {
            error = (e as Error).message
        } finally {
            saving = false
        }
    }
</script>

<Dialog title={selected ? `Versión ${selected.number}` : 'Historial'} {onclose}>
    <Alert message={error} />

    {#if selected}
        <div class="flex flex-col gap-4">
            <p class="etiqueta break-words">{moment(selected.createdAt)}{selected.author ? ` · ${selected.author}` : ''}</p>
            <div class="flex flex-col gap-2">
                <h3 class="text-lg font-bold break-words">{selected.title}</h3>
                <div class="flex flex-wrap items-center gap-1.5">
                    <StateBadge state={selected.state} />
                    {#if selected.type}
                        <span class="pastilla bg-hueco text-apagado">{selected.type}</span>
                    {/if}
                    {#each selected.tags as tag (tag)}
                        <span class="pastilla bg-acento-suave font-normal text-acento lowercase">{tag}</span>
                    {/each}
                </div>
                {#if selected.summary}
                    <p class="border-l-3 border-acento pl-3 text-sm whitespace-pre-line break-words">{selected.summary}</p>
                {/if}
            </div>
            <div class="max-h-[50dvh] overflow-y-auto rounded-sm border border-borde p-3">
                {#if selected.body.trim() !== ''}
                    <Markdown source={selected.body} files={document.files} links={document.links} />
                {:else}
                    <p class="text-apagado">Sin texto.</p>
                {/if}
            </div>
            <div class="flex flex-wrap justify-end gap-2.5 border-t border-borde pt-4">
                <button type="button" class="boton-secundario" onclick={() => selected = null}>Volver al historial</button>
                {#if selected.number !== document.version}
                    <button type="button" class="boton" disabled={saving} onclick={restore}>Recuperar versión</button>
                {/if}
            </div>
        </div>
    {:else if versions === null}
        <p class="text-sm text-apagado">Cargando el historial…</p>
    {:else}
        <ul class="flex flex-col rounded-sm border border-borde">
            {#each versions as version (version.number)}
                <li class="border-b border-borde last:border-b-0">
                    <button type="button" class="flex min-h-11 w-full flex-col gap-0.5 px-3 py-2.5 text-left hover:bg-papel" onclick={() => selected = version}>
                        <span class="flex flex-wrap items-center gap-2">
                            <span class="cifra font-mono text-sm font-semibold">v{version.number}</span>
                            {#if version.number === document.version}
                                <span class="pastilla bg-acento-suave text-acento">Actual</span>
                            {/if}
                            {#if version.restoredFrom !== null}
                                <span class="pastilla bg-info-suave text-info">Recupera la v{version.restoredFrom}</span>
                            {/if}
                        </span>
                        <span class="text-sm break-words">{version.title}</span>
                        <span class="text-[13px] text-apagado">{moment(version.createdAt)}{version.author ? ` · ${version.author}` : ''}</span>
                    </button>
                </li>
            {/each}
        </ul>
    {/if}
</Dialog>
