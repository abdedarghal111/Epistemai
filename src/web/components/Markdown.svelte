<!--
@component
El texto de un documento en Markdown, pintado con elementos de la web a partir del árbol que da parseMarkdown (@see
/src/lib/Markdown.mts), sin HTML. Los títulos bajan un nivel (# es un h2, debajo del título del documento). Los
enlaces y las imágenes de los adjuntos (adjunto:UUID) llevan a DOCUMENT_FILE_API_URL; los que no están en files (no
existen o el usuario no los puede ver) se muestran como «Adjunto no disponible». Las citas de los documentos enlazados
(documento:UUID) llevan a su página; las que no están en links, como «Documento no disponible».

Uso:  <Markdown source={document.body} files={document.files} links={document.links} />
-->
<script lang="ts">
    import { attachmentOf, documentLinkOf, parseMarkdown, type Block, type Inline } from '@lib/Markdown.mts'
    import { DOCUMENT_FILE_API_URL, DOCUMENT_URL, type DocumentFile, type DocumentLink } from '@lib/api/DocumentsApi.mts'
    import { INLINE_TYPES } from '@lib/api/FilesApi.mts'

    interface Props {
        source: string
        files: DocumentFile[]
        // los documentos enlazados (sin ellos, sus citas se ven como no disponibles)
        links?: DocumentLink[]
    }

    let { source, files, links = [] }: Props = $props()

    const blocks = $derived(parseMarkdown(source))

    /** El tamaño de cada nivel de título. */
    const HEADING_CLASSES = ['', 'text-2xl', 'text-xl', 'text-[17px]', 'text-base', 'text-base', 'text-base']

    /** La alineación de las celdas de cada columna. */
    const ALIGN_CLASSES = { left: 'text-left', center: 'text-center', right: 'text-right' }

    /**
     * El adjunto al que lleva una dirección, si es de un adjunto
     *
     * @returns El adjunto, null si es de un adjunto que no está o undefined si no es de un adjunto
     */
    function attachment(href: string): DocumentFile | null | undefined {
        let uuid = attachmentOf(href)
        return uuid === null ? undefined : files.find(file => file.uuid === uuid) ?? null
    }

    /**
     * El documento enlazado al que lleva una dirección, si es de un enlace a un documento
     *
     * @returns El enlace, null si es de un enlace que no está o undefined si no es de un enlace a un documento
     */
    function documentLink(href: string): DocumentLink | null | undefined {
        let uuid = documentLinkOf(href)
        return uuid === null ? undefined : links.find(link => link.uuid === uuid) ?? null
    }

    /**
     * La url del archivo de un adjunto
     */
    function fileUrl(file: DocumentFile): string {
        return `${DOCUMENT_FILE_API_URL}?id=${file.uuid}`
    }

    /**
     * Si un adjunto es una imagen que se ve en la página
     */
    function isImage(file: DocumentFile): boolean {
        return (INLINE_TYPES as readonly string[]).includes(file.type)
    }
</script>

{#snippet missing(text = 'Adjunto no disponible')}
    <span class="rounded-sm bg-hueco px-1.5 py-0.5 text-sm text-apagado">{text}</span>
{/snippet}

{#snippet inlines(nodes: Inline[])}
    {#each nodes as node, index (index)}
        {#if node.kind === 'text'}
            {node.text}
        {:else if node.kind === 'strong'}
            <strong class="font-semibold">{@render inlines(node.children)}</strong>
        {:else if node.kind === 'em'}
            <em>{@render inlines(node.children)}</em>
        {:else if node.kind === 'del'}
            <del>{@render inlines(node.children)}</del>
        {:else if node.kind === 'code'}
            <code class="rounded-sm bg-hueco px-1 py-0.5 font-mono text-[14px] break-words">{node.text}</code>
        {:else if node.kind === 'break'}
            <br>
        {:else if node.kind === 'link'}
            {@const file = attachment(node.href)}
            {@const linked = documentLink(node.href)}
            {#if linked === null}
                {@render missing('Documento no disponible')}
            {:else if linked !== undefined}
                <a class="break-words text-acento underline" href="{DOCUMENT_URL}?id={linked.id}">{@render inlines(node.children)}</a>
            {:else if file === null}
                {@render missing()}
            {:else if file === undefined}
                <a class="break-words text-acento underline" href={node.href} target={node.href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">{@render inlines(node.children)}</a>
            {:else}
                <a class="break-words text-acento underline" href={fileUrl(file)} target="_blank" rel="noopener">{@render inlines(node.children)}</a>
            {/if}
        {:else if node.kind === 'image'}
            {@const file = attachment(node.src)}
            {#if file && isImage(file)}
                <a href={fileUrl(file)} target="_blank" rel="noopener" class="my-2 block">
                    <img class="max-w-full rounded-sm" src={fileUrl(file)} alt={node.alt} loading="lazy">
                </a>
            {:else if file}
                <a class="break-words text-acento underline" href={fileUrl(file)} target="_blank" rel="noopener">{node.alt || file.name}</a>
            {:else}
                {@render missing()}
            {/if}
        {/if}
    {/each}
{/snippet}

{#snippet children(list: Block[])}
    {#each list as block, index (index)}
        {#if block.kind === 'heading'}
            <svelte:element this={`h${Math.min(block.level + 1, 6)}`} class={['mt-8 mb-3 font-bold tracking-[-0.01em] break-words first:mt-0', HEADING_CLASSES[block.level]]}>
                {@render inlines(block.children)}
            </svelte:element>
        {:else if block.kind === 'paragraph'}
            <p class="my-3 break-words first:mt-0 last:mb-0">{@render inlines(block.children)}</p>
        {:else if block.kind === 'list'}
            <svelte:element this={block.ordered ? 'ol' : 'ul'} start={block.ordered && block.start !== 1 ? block.start : undefined}
                class={['my-3 flex flex-col gap-1 pl-6 marker:text-apagado first:mt-0 last:mb-0', block.ordered ? 'list-decimal' : 'list-disc']}>
                {#each block.items as item, itemIndex (itemIndex)}
                    <li class="pl-1 break-words [&>p]:my-1">{@render children(item)}</li>
                {/each}
            </svelte:element>
        {:else if block.kind === 'quote'}
            <blockquote class="my-3 border-l-3 border-borde-fuerte pl-4 text-apagado first:mt-0 last:mb-0">{@render children(block.children)}</blockquote>
        {:else if block.kind === 'code'}
            <pre class="my-3 overflow-x-auto rounded-sm bg-hueco p-3 font-mono text-[14px] leading-normal first:mt-0 last:mb-0"><code>{block.text}</code></pre>
        {:else if block.kind === 'table'}
            <div class="my-3 overflow-x-auto rounded-sm border border-borde first:mt-0 last:mb-0">
                <table class="w-full border-collapse text-[15px] wrap-normal">
                    <thead>
                        <tr class="border-b border-borde bg-hueco">
                            {#each block.head as cell, column (column)}
                                <th class={['etiqueta px-3 py-2 font-normal whitespace-nowrap', ALIGN_CLASSES[block.align[column] ?? 'left']]}>{@render inlines(cell)}</th>
                            {/each}
                        </tr>
                    </thead>
                    <tbody>
                        {#each block.rows as row, rowIndex (rowIndex)}
                            <tr class="border-b border-borde last:border-b-0">
                                {#each row as cell, column (column)}
                                    <td class={['px-3 py-2 align-top', block.align[column] === 'right' && 'cifra font-mono whitespace-nowrap', ALIGN_CLASSES[block.align[column] ?? 'left']]}>{@render inlines(cell)}</td>
                                {/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
            </div>
        {:else if block.kind === 'rule'}
            <hr class="my-6 border-borde">
        {/if}
    {/each}
{/snippet}

<div class="max-w-[75ch] text-base leading-[1.7] text-tinta">
    {@render children(blocks)}
</div>
