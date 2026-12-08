<!--
@component
El editor de un documento: crea uno nuevo o cambia el de ?id=… en la url. Tiene el título, el tipo (con los que ya se
usan como sugerencias), el estado, si está visible o escondido, las etiquetas (separadas por comas), el resumen y el
texto en Markdown con su vista
previa (al lado en el escritorio y en otra pestaña en el teléfono). En un documento guardado, sus adjuntos: elegir un
archivo de la biblioteca (@see FileLibrary.svelte), ponerlo en el texto donde está el cursor y quitarlo del documento
sin borrarlo de la biblioteca; y sus documentos enlazados: elegir uno (@see DocumentPicker.svelte), citarlo en el
texto donde está el cursor y quitar el enlace. Al guardar, lleva al documento. Habla con DOCUMENTS_API_URL,
DOCUMENT_FILES_API_URL y DOCUMENT_LINKS_API_URL (@see /src/lib/api/DocumentsApi.mts).

Uso:  <DocumentEditor client:load />
-->
<script lang="ts">
    import { onMount } from 'svelte'
    import { callApi } from '@src/web/api.client.mts'
    import { confirmAction } from '@src/web/confirm.client.mts'
    import Alert from '@components/Alert.svelte'
    import Field from '@components/Field.svelte'
    import FileLibrary from '@components/FileLibrary.svelte'
    import Icon from '@components/Icon.svelte'
    import DocumentPicker from '@components/DocumentPicker.svelte'
    import Markdown from '@components/Markdown.svelte'
    import Segmented from '@components/Segmented.svelte'
    import {
        ATTACHMENT_SCHEME,
        DOCUMENT_FILES_API_URL,
        DOCUMENT_LINKS_API_URL,
        DOCUMENT_STATE_NAMES,
        DOCUMENT_STATES,
        DOCUMENT_URL,
        DOCUMENTS_API_URL,
        LINK_SCHEME,
        MAX_DOCUMENT_BODY,
        MAX_DOCUMENT_SUMMARY,
        MAX_DOCUMENT_TITLE,
        MAX_DOCUMENT_TYPE,
        splitTags,
        type DELETEDocumentFilesType,
        type DELETEDocumentLinksType,
        type DocumentFields,
        type DocumentFile,
        type DocumentItem,
        type DocumentLink,
        type DocumentState,
        type GETDocumentsType,
        type GETDocumentType,
        type PATCHDocumentsType,
        type POSTDocumentFilesType,
        type POSTDocumentLinksType,
        type POSTDocumentsType,
    } from '@lib/api/DocumentsApi.mts'
    import { fileSize, INLINE_TYPES, type StoredFile } from '@lib/api/FilesApi.mts'
    import { HOME_URL } from '@lib/api/HomeApi.mts'

    /** Las pestañas del texto en el teléfono. */
    const TABS = [{ id: 'write', name: 'Texto' }, { id: 'preview', name: 'Vista previa' }]

    /** Los estados, para elegirlos. */
    const STATES = DOCUMENT_STATES.map(state => ({ id: state, name: DOCUMENT_STATE_NAMES[state] }))

    /** Las visibilidades, para elegirlas. */
    const VISIBILITIES = [{ id: 'visible', name: 'Visible' }, { id: 'hidden', name: 'Escondido' }]

    // el id del documento (null: uno nuevo) y la versión que se está editando
    let id = $state<number | null>(null)
    let version = 0
    let title = $state('')
    let type = $state('')
    let documentState = $state<DocumentState>('testing')
    let visibility = $state('visible')
    let tags = $state('')
    let summary = $state('')
    let body = $state('')
    let files = $state<DocumentFile[]>([])
    let links = $state<DocumentLink[]>([])
    let types = $state<string[]>([])
    let knownTags = $state<string[]>([])

    let loading = $state(true)
    let saving = $state(false)
    let error = $state('')
    let filesError = $state('')
    let linksError = $state('')
    let tab = $state('write')
    let choosing = $state(false)
    let choosingDocument = $state(false)
    // lo guardado, para avisar al salir con cambios sin guardar
    let saved = ''
    let textarea = $state<HTMLTextAreaElement>()

    const fields = $derived<DocumentFields>({ title, summary, tags: splitTags(tags), type, state: documentState, body })
    const hidden = $derived(visibility === 'hidden')
    // lo que se guardaría, para compararlo con lo guardado
    const current = $derived(JSON.stringify({ ...fields, hidden }))
    const unknownTags = $derived(knownTags.filter(tag => !fields.tags.some(other => other.toLowerCase() === tag.toLowerCase())))

    onMount(async () => {
        let param = new URLSearchParams(location.search).get('id')
        try {
            if (param === null) {
                let data = await callApi<GETDocumentsType.server>(DOCUMENTS_API_URL)
                types = data.types
                knownTags = data.tags
            } else {
                let data = await callApi<GETDocumentType.server>(`${DOCUMENTS_API_URL}?id=${Number(param)}`)
                let document = data.document
                id = document.id
                version = document.version
                title = document.title
                type = document.type
                documentState = document.state
                visibility = document.hidden ? 'hidden' : 'visible'
                tags = document.tags.join(', ')
                summary = document.summary
                body = document.body
                files = document.files
                links = document.links
                types = data.types
                knownTags = data.tags
            }
            saved = current
        } catch (e) {
            error = (e as Error).message
        } finally {
            loading = false
        }
    })

    /**
     * Pide confirmar la salida si hay cambios sin guardar
     */
    function beforeUnload(event: BeforeUnloadEvent) {
        if (!loading && !saving && current !== saved) {
            event.preventDefault()
        }
    }

    /**
     * Guarda el documento y lleva a él
     */
    async function save(event: SubmitEvent) {
        event.preventDefault()
        saving = true
        error = ''
        try {
            let document = id === null
                ? await callApi<POSTDocumentsType.server>(DOCUMENTS_API_URL, 'POST', { ...fields, hidden } satisfies POSTDocumentsType.client)
                : await callApi<PATCHDocumentsType.server>(DOCUMENTS_API_URL, 'PATCH', { ...fields, hidden, id, version } satisfies PATCHDocumentsType.client)
            location.href = `${DOCUMENT_URL}?id=${document.id}`
        } catch (e) {
            error = (e as Error).message
            saving = false
        }
    }

    /**
     * Añade una etiqueta sugerida
     */
    function addTag(tag: string) {
        tags = [...fields.tags, tag].join(', ')
    }

    /**
     * Enlaza al documento el archivo elegido en la biblioteca
     */
    async function link(file: StoredFile) {
        choosing = false
        filesError = ''
        try {
            let payload: POSTDocumentFilesType.client = { documentId: id!, fileId: file.id }
            files = [...files, await callApi<POSTDocumentFilesType.server>(DOCUMENT_FILES_API_URL, 'POST', payload)]
        } catch (e) {
            filesError = (e as Error).message
        }
    }

    /**
     * Quita un adjunto del documento, tras confirmarlo (el archivo sigue en la biblioteca)
     */
    async function unlink(file: DocumentFile) {
        let used = body.includes(`${ATTACHMENT_SCHEME}${file.uuid}`)
        let text = `El archivo sigue en la biblioteca.${used ? ' El texto lo usa: donde aparece se verá «Adjunto no disponible».' : ''}`
        if (!await confirmAction(`¿Quitar «${file.name}» del documento?`, text, 'Quitar del documento')) {
            return
        }
        filesError = ''
        try {
            let payload: DELETEDocumentFilesType.client = { documentId: id!, uuid: file.uuid }
            await callApi<DELETEDocumentFilesType.server>(DOCUMENT_FILES_API_URL, 'DELETE', payload)
            files = files.filter(other => other.uuid !== file.uuid)
        } catch (e) {
            filesError = (e as Error).message
        }
    }

    /**
     * Pone un adjunto en el texto, donde está el cursor y en su propio párrafo: las imágenes como imagen y el resto
     * como enlace
     */
    function insert(file: DocumentFile) {
        let name = file.name.replace(/[[\]\\]/g, '')
        let image = (INLINE_TYPES as readonly string[]).includes(file.type)
        let start = textarea?.selectionStart ?? body.length
        let end = textarea?.selectionEnd ?? body.length
        let before = body.slice(0, start)
        let after = body.slice(end)
        let opening = before === '' || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n'
        let closing = after === '' || after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n'
        place(`${opening}${image ? '!' : ''}[${name}](${ATTACHMENT_SCHEME}${file.uuid})${closing}`)
    }

    /**
     * Pone un texto en lugar de lo seleccionado (o donde está el cursor) y deja el cursor detrás
     */
    function place(snippet: string) {
        let start = textarea?.selectionStart ?? body.length
        let end = textarea?.selectionEnd ?? body.length
        body = `${body.slice(0, start)}${snippet}${body.slice(end)}`
        tab = 'write'
        requestAnimationFrame(() => {
            textarea?.focus()
            textarea?.setSelectionRange(start + snippet.length, start + snippet.length)
        })
    }

    /**
     * Enlaza al documento el documento elegido
     */
    async function linkDocument(target: DocumentItem) {
        choosingDocument = false
        linksError = ''
        try {
            let payload: POSTDocumentLinksType.client = { documentId: id!, targetId: target.id }
            links = [...links, await callApi<POSTDocumentLinksType.server>(DOCUMENT_LINKS_API_URL, 'POST', payload)]
        } catch (e) {
            linksError = (e as Error).message
        }
    }

    /**
     * Quita un enlace del documento, tras confirmarlo (el documento enlazado no cambia)
     */
    async function unlinkDocument(link: DocumentLink) {
        let used = body.includes(`${LINK_SCHEME}${link.uuid}`)
        let text = `El documento enlazado no cambia.${used ? ' El texto lo cita: donde aparece se verá «Documento no disponible».' : ''}`
        if (!await confirmAction(`¿Quitar el enlace a «${link.title}»?`, text, 'Quitar el enlace')) {
            return
        }
        linksError = ''
        try {
            let payload: DELETEDocumentLinksType.client = { documentId: id!, uuid: link.uuid }
            await callApi<DELETEDocumentLinksType.server>(DOCUMENT_LINKS_API_URL, 'DELETE', payload)
            links = links.filter(other => other.uuid !== link.uuid)
        } catch (e) {
            linksError = (e as Error).message
        }
    }

    /**
     * Cita un documento enlazado en el texto, donde está el cursor: con el texto seleccionado o, si no lo hay, con su
     * título
     */
    function cite(link: DocumentLink) {
        let start = textarea?.selectionStart ?? body.length
        let end = textarea?.selectionEnd ?? body.length
        let selected = body.slice(start, end).trim()
        let label = (selected !== '' && !selected.includes('\n') ? selected : link.title).replace(/[[\]\\]/g, '')
        place(`[${label}](${LINK_SCHEME}${link.uuid})`)
    }
</script>

<svelte:window onbeforeunload={beforeUnload} />

<a class="toque inline-flex items-center gap-1 text-sm font-semibold text-acento hover:underline" href={id === null ? HOME_URL : `${DOCUMENT_URL}?id=${id}`}>
    <Icon name="previous" size={16} strokeWidth={2.4} />
    {id === null ? 'Documentos' : 'Volver al documento'}
</a>

{#if loading}
    <p class="py-8 text-center text-apagado">Cargando el documento…</p>
{:else}
    <form class="mt-3 flex flex-col gap-5 pb-24 md:pb-0" onsubmit={save}>
        <h1 class="text-2xl font-bold tracking-[-0.02em] md:text-[22px]">{id === null ? 'Nuevo documento' : 'Editar documento'}</h1>

        <div class="tarjeta grid gap-4 p-4 md:grid-cols-2">
            <Field label="Título" class="md:col-span-2">
                <input class="campo" required maxlength={MAX_DOCUMENT_TITLE} bind:value={title}>
            </Field>
            <Field label="Tipo" class="md:col-span-2">
                <input class="campo" list="document-types" maxlength={MAX_DOCUMENT_TYPE} placeholder="Prueba, guía, ficha…" bind:value={type}>
                <datalist id="document-types">
                    {#each types as option (option)}
                        <option value={option}></option>
                    {/each}
                </datalist>
            </Field>
            <div class="flex flex-col gap-1.5">
                <span class="etiqueta">Estado</span>
                <Segmented label="Estado" options={STATES} bind:value={documentState} stretch />
            </div>
            <div class="flex flex-col gap-1.5">
                <span class="etiqueta">Visibilidad</span>
                <Segmented label="Visibilidad" options={VISIBILITIES} bind:value={visibility} stretch />
                {#if hidden}
                    <p class="text-[13px] text-apagado">Solo lo ven los editores y la administración.</p>
                {/if}
            </div>
            <div class="flex flex-col gap-1.5 md:col-span-2">
                <Field label="Etiquetas">
                    <input class="campo" placeholder="Separadas por comas" autocapitalize="none" bind:value={tags}>
                </Field>
                {#if unknownTags.length > 0}
                    <div class="flex flex-wrap gap-1.5" aria-label="Etiquetas que ya se usan">
                        {#each unknownTags.slice(0, 20) as tag (tag)}
                            <button type="button" class="toque pastilla max-w-60 bg-hueco font-normal text-apagado lowercase hover:text-acento" onclick={() => addTag(tag)}>+ {tag}</button>
                        {/each}
                    </div>
                {/if}
            </div>
            <Field label="Resumen" class="md:col-span-2">
                <textarea class="campo min-h-20 resize-y" rows="3" maxlength={MAX_DOCUMENT_SUMMARY} bind:value={summary}></textarea>
            </Field>
        </div>

        <section class="flex flex-col gap-3" aria-label="Texto">
            <div class="flex items-center justify-between gap-3">
                <h2 class="etiqueta">Texto en Markdown</h2>
                <Segmented label="Ver" options={TABS} bind:value={tab} class="md:hidden" />
            </div>
            <div class="grid gap-4 md:grid-cols-2">
                <textarea bind:this={textarea} class={['campo min-h-[60dvh] resize-y font-mono text-[15px] leading-relaxed', tab !== 'write' && 'max-md:hidden']}
                    aria-label="Texto en Markdown" maxlength={MAX_DOCUMENT_BODY} spellcheck="true" bind:value={body}></textarea>
                <div class={['tarjeta min-h-[60dvh] overflow-x-auto p-4', tab !== 'preview' && 'max-md:hidden']} aria-label="Vista previa">
                    {#if body.trim() === ''}
                        <p class="text-apagado">La vista previa aparece al escribir.</p>
                    {:else}
                        <Markdown source={body} {files} {links} />
                    {/if}
                </div>
            </div>
        </section>

        <section class="tarjeta flex flex-col gap-3 p-4" aria-label="Adjuntos">
            <h2 class="etiqueta">Adjuntos</h2>
            {#if id === null}
                <p class="text-sm text-apagado">Guarda el documento para adjuntarle archivos.</p>
            {:else}
                <Alert message={filesError} />
                {#if files.length > 0}
                    <ul class="flex flex-col rounded-sm border border-borde">
                        {#each files as file (file.uuid)}
                            <li class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-borde px-3 py-2 last:border-b-0">
                                <span class="shrink-0 text-acento"><Icon name="clip" size={18} /></span>
                                <span class="flex min-w-0 grow basis-40 flex-col">
                                    <span class="text-[13px] font-medium break-all">{file.name}</span>
                                    <span class="cifra font-mono text-xs text-apagado">{fileSize(file.bytes)}</span>
                                </span>
                                <span class="flex gap-2">
                                    <button type="button" class="boton-secundario px-3 py-1.5 text-[13px]" onclick={() => insert(file)}>Poner en el texto</button>
                                    <button type="button" class="boton-secundario px-3 py-1.5 text-[13px]" onclick={() => unlink(file)}>Quitar</button>
                                </span>
                            </li>
                        {/each}
                    </ul>
                {/if}
                <button type="button" class="hueco flex min-h-11 items-center justify-center gap-2 px-3 py-2.5" onclick={() => choosing = true}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                    Adjuntar un archivo de la biblioteca
                </button>
            {/if}
        </section>

        <section class="tarjeta flex flex-col gap-3 p-4" aria-label="Documentos enlazados">
            <h2 class="etiqueta">Documentos enlazados</h2>
            {#if id === null}
                <p class="text-sm text-apagado">Guarda el documento para enlazarle otros.</p>
            {:else}
                <Alert message={linksError} />
                {#if links.length > 0}
                    <ul class="flex flex-col rounded-sm border border-borde">
                        {#each links as link (link.uuid)}
                            <li class="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-borde px-3 py-2 last:border-b-0">
                                <span class="shrink-0 text-acento"><Icon name="link" size={18} /></span>
                                <span class="min-w-0 grow basis-40 text-[13px] font-medium break-words">{link.title}</span>
                                <span class="flex gap-2">
                                    <button type="button" class="boton-secundario px-3 py-1.5 text-[13px]" onclick={() => cite(link)}>Citar en el texto</button>
                                    <button type="button" class="boton-secundario px-3 py-1.5 text-[13px]" onclick={() => unlinkDocument(link)}>Quitar</button>
                                </span>
                            </li>
                        {/each}
                    </ul>
                {/if}
                <button type="button" class="hueco flex min-h-11 items-center justify-center gap-2 px-3 py-2.5" onclick={() => choosingDocument = true}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                    Enlazar un documento
                </button>
            {/if}
        </section>

        <Alert message={error} />

        <div class="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex justify-end gap-2.5 border-t border-borde bg-hoja px-4 py-3 md:static md:border-0 md:bg-transparent md:p-0">
            <a class="boton-secundario inline-flex items-center" href={id === null ? HOME_URL : `${DOCUMENT_URL}?id=${id}`}>Cancelar</a>
            <button type="submit" class="boton" disabled={saving}>{saving ? 'Guardando…' : 'Guardar'}</button>
        </div>
    </form>

    {#if choosing}
        <FileLibrary onselect={link} onclose={() => choosing = false} />
    {/if}

    {#if choosingDocument}
        <DocumentPicker current={id!} exclude={links.map(other => other.id)} onselect={linkDocument} onclose={() => choosingDocument = false} />
    {/if}
{/if}
