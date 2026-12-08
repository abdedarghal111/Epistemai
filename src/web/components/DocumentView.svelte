<!--
@component
Un documento abierto (el de ?id=… en la url): el tipo y la fecha, el título, el estado y las etiquetas, el resumen, el
texto en Markdown (@see Markdown.svelte), sus adjuntos y sus relacionados: los documentos a los que enlaza y los que
lo enlazan, por su título y con un enlace a cada uno. Con un rol que puede cambiar, el botón para editarlo; con el
de la administración, su historial de versiones (@see DocumentHistory.svelte) y el botón para borrarlo. Habla con
DOCUMENTS_API_URL (@see /src/lib/api/DocumentsApi.mts).

Uso:  <DocumentView client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { confirmAction } from '@src/web/confirm.client.mts'
    import { shortDate } from '@lib/Dates.mts'
    import Alert from '@components/Alert.svelte'
    import DocumentHistory from '@components/DocumentHistory.svelte'
    import Icon from '@components/Icon.svelte'
    import Markdown from '@components/Markdown.svelte'
    import StateBadge from '@components/StateBadge.svelte'
    import {
        DOCUMENT_EDIT_URL,
        DOCUMENT_FILE_API_URL,
        DOCUMENT_URL,
        DOCUMENTS_API_URL,
        type DELETEDocumentsType,
        type FullDocument,
        type GETDocumentType,
    } from '@lib/api/DocumentsApi.mts'
    import { fileSize } from '@lib/api/FilesApi.mts'
    import { HOME_URL } from '@lib/api/HomeApi.mts'
    import { canDelete, canEdit, type Role } from '@lib/api/AccountApi.mts'

    let document = $state<FullDocument | null>(null)
    let role = $state<Role>('visitor')
    let loading = $state(true)
    let error = $state('')
    let historyOpen = $state(false)

    onMount(async () => {
        try {
            let id = Number(new URLSearchParams(location.search).get('id'))
            let data = await callApi<GETDocumentType.server>(`${DOCUMENTS_API_URL}?id=${id}`)
            document = data.document
            role = data.role
            window.document.title = `${data.document.title} — ${window.document.title.split(' — ').at(-1)}`
        } catch (e) {
            error = (e as Error).message
        } finally {
            loading = false
        }
    })

    /**
     * Borra el documento, tras confirmarlo, y vuelve a la lista
     */
    async function remove() {
        if (document === null || !await confirmAction(`¿Borrar «${document.title}»?`, 'Se borra con todas sus versiones. Sus adjuntos siguen en la biblioteca.', 'Borrar documento')) {
            return
        }
        error = ''
        try {
            let payload: DELETEDocumentsType.client = { id: document.id }
            await callApi<DELETEDocumentsType.server>(DOCUMENTS_API_URL, 'DELETE', payload)
            location.href = HOME_URL
        } catch (e) {
            error = (e as Error).message
        }
    }
</script>

<a class="toque inline-flex items-center gap-1 text-sm font-semibold text-acento hover:underline" href={HOME_URL}>
    <Icon name="previous" size={16} strokeWidth={2.4} />
    Documentos
</a>

<div class="mt-3">
    <Alert message={error} />
</div>

{#if loading}
    <p class="py-8 text-center text-apagado">Cargando el documento…</p>
{:else if document}
    <article class="tarjeta mt-3 flex flex-col gap-5 px-4 py-5 md:px-8 md:py-7">
        <header class="flex flex-col gap-3">
            <div class="flex flex-wrap items-start justify-between gap-3">
                <span class="etiqueta break-words">{document.type || 'Sin tipo'} · Actualizado el {shortDate(document.updatedAt, true)}{document.updatedBy ? ` por ${document.updatedBy}` : ''}</span>
                {#if canEdit(role)}
                    <div class="flex w-full flex-wrap gap-2 md:w-auto">
                        <a class="boton grow text-center md:grow-0" href="{DOCUMENT_EDIT_URL}?id={document.id}">Editar</a>
                        {#if role === 'admin'}
                            <button type="button" class="boton-secundario grow md:grow-0" onclick={() => historyOpen = true}>Historial · v{document.version}</button>
                        {/if}
                        {#if canDelete(role)}
                            <button type="button" class="min-h-11 grow rounded-md bg-alerta-suave px-4 py-2.5 text-sm font-semibold text-alerta md:min-h-0 md:grow-0" onclick={remove}>Borrar</button>
                        {/if}
                    </div>
                {/if}
            </div>
            <h1 class="text-2xl font-bold tracking-[-0.02em] break-words md:text-3xl">{document.title}</h1>
            <div class="flex flex-wrap items-center gap-1.5">
                <StateBadge state={document.state} hidden={document.hidden} />
                {#each document.tags as tag (tag)}
                    <span class="pastilla bg-acento-suave font-normal text-acento lowercase">{tag}</span>
                {/each}
            </div>
        </header>

        {#if document.summary}
            <section class="border-l-3 border-acento bg-hoja py-1 pl-4" aria-label="Resumen">
                <span class="etiqueta">Resumen</span>
                <p class="mt-1 whitespace-pre-line break-words">{document.summary}</p>
            </section>
        {/if}

        {#if document.body.trim() !== ''}
            <Markdown source={document.body} files={document.files} links={document.links} />
        {:else}
            <p class="text-apagado">Este documento todavía no tiene texto.</p>
        {/if}

        {#if document.files.length > 0}
            <section class="flex flex-col gap-2 border-t border-borde pt-4">
                <h2 class="etiqueta">Adjuntos</h2>
                <ul class="flex flex-col gap-1">
                    {#each document.files as file (file.uuid)}
                        <li>
                            <a class="flex min-h-11 items-center gap-3 rounded-sm px-2 py-1.5 hover:bg-papel" href="{DOCUMENT_FILE_API_URL}?id={file.uuid}" target="_blank" rel="noopener">
                                <span class="shrink-0 text-acento"><Icon name="clip" size={18} /></span>
                                <span class="min-w-0 grow text-[13px] font-medium break-all">{file.name}</span>
                                <span class="cifra shrink-0 font-mono text-xs text-apagado">{fileSize(file.bytes)}</span>
                            </a>
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}

        {#if document.links.length > 0 || document.linkedFrom.length > 0}
            <section class="flex flex-col gap-3 border-t border-borde pt-4" aria-labelledby="relacionados">
                <h2 id="relacionados" class="etiqueta">Relacionados</h2>
                {#each [{ name: 'Enlaza a', list: document.links }, { name: 'Lo enlazan', list: document.linkedFrom }] as group (group.name)}
                    {#if group.list.length > 0}
                        <div class="flex flex-col gap-1">
                            <h3 class="text-[13px] text-apagado">{group.name}</h3>
                            <ul class="flex flex-col gap-1">
                                {#each group.list as related (related.id)}
                                    <li>
                                        <a class="flex min-h-11 items-center gap-3 rounded-sm px-2 py-1.5 hover:bg-papel" href="{DOCUMENT_URL}?id={related.id}">
                                            <span class="shrink-0 text-acento"><Icon name="link" size={18} /></span>
                                            <span class="min-w-0 grow text-sm font-medium break-words">{related.title}</span>
                                        </a>
                                    </li>
                                {/each}
                            </ul>
                        </div>
                    {/if}
                {/each}
            </section>
        {/if}

        <footer class="etiqueta border-t border-borde pt-4 break-words">
            Creado el {shortDate(document.createdAt, true)}{document.createdBy ? ` por ${document.createdBy}` : ''}
        </footer>
    </article>

    {#if historyOpen}
        <DocumentHistory {document} onrestore={restored => document = restored} onclose={() => historyOpen = false} />
    {/if}
{/if}
