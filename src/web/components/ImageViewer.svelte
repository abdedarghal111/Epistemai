<!--
@component
Un visor de imágenes a pantalla completa: muestra una imagen con su nombre y su posición, pasa a la anterior o a la
siguiente (con los botones, las flechas del teclado o deslizando) y la amplía con la rueda, con dos dedos, con doble
clic o con los botones de zoom; ampliada, se mueve arrastrándola. Se cierra con su botón o con Escape, y entonces
llama a onclose.

Uso:  {#if viewing !== null}<ImageViewer images={[{ src, name }]} start={viewing} onclose={() => viewing = null} />{/if}
-->
<script lang="ts">
    import { onMount, untrack } from 'svelte'
    import Icon from '@components/Icon.svelte'

    interface Props {
        images: { src: string, name: string }[]
        // la posición de la imagen que se muestra al abrirlo
        start: number
        onclose: () => void
    }

    let { images, start, onclose }: Props = $props()

    /** El zoom máximo. */
    const MAX_SCALE = 8
    /** Lo que hay que deslizar, en px, para pasar de imagen. */
    const SWIPE = 60

    let dialog: HTMLDialogElement
    let stage: HTMLDivElement
    let index = $state(untrack(() => start))
    let scale = $state(1)
    let x = $state(0)
    let y = $state(0)
    // los dedos o el ratón que están pulsando, por su id
    let pointers = new Map<number, { x: number, y: number }>()
    // dónde empezó a pulsar el primer dedo
    let startPoint: { x: number, y: number } | null = null

    const image = $derived(images[index]!)

    onMount(() => {
        dialog.showModal()
        stage.addEventListener('wheel', wheel, { passive: false })
    })

    /**
     * Quita el zoom y vuelve a centrar la imagen
     */
    function reset() {
        scale = 1
        x = 0
        y = 0
    }

    /**
     * Pasa a otra imagen, sin zoom
     *
     * @param step - -1: la anterior; 1: la siguiente
     */
    function go(step: number) {
        index = (index + step + images.length) % images.length
        reset()
    }

    /**
     * Amplía o reduce la imagen dejando fijo un punto de la pantalla
     *
     * @param factor - Por cuánto se multiplica el zoom
     * @param clientX - La x del punto fijo (por defecto, el centro)
     * @param clientY - La y del punto fijo (por defecto, el centro)
     */
    function zoom(factor: number, clientX?: number, clientY?: number) {
        let rect = stage.getBoundingClientRect()
        let px = (clientX ?? rect.left + rect.width / 2) - rect.left - rect.width / 2
        let py = (clientY ?? rect.top + rect.height / 2) - rect.top - rect.height / 2
        let next = Math.min(MAX_SCALE, Math.max(1, scale * factor))
        if (next === 1) {
            reset()
            return
        }
        let applied = next / scale
        x = px - (px - x) * applied
        y = py - (py - y) * applied
        scale = next
    }

    /**
     * La distancia y el punto medio entre los dos primeros dedos
     */
    function pinch(): { distance: number, x: number, y: number } {
        let [a, b] = [...pointers.values()] as [{ x: number, y: number }, { x: number, y: number }]
        return { distance: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    }

    /**
     * Empieza a seguir un dedo o el ratón
     */
    function pointerDown(event: PointerEvent) {
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        startPoint = pointers.size === 1 ? { x: event.clientX, y: event.clientY } : null
        stage.setPointerCapture(event.pointerId)
    }

    /**
     * Con dos dedos, amplía o reduce; con uno y la imagen ampliada, la mueve
     */
    function pointerMove(event: PointerEvent) {
        let previous = pointers.get(event.pointerId)
        if (!previous) {
            return
        }
        if (pointers.size === 2) {
            let before = pinch()
            pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
            let after = pinch()
            zoom(after.distance / before.distance, after.x, after.y)
            return
        }
        pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (scale > 1) {
            x += event.clientX - previous.x
            y += event.clientY - previous.y
        }
    }

    /**
     * Deja de seguir un dedo o el ratón; sin zoom, si se ha deslizado de lado, pasa de imagen
     */
    function pointerUp(event: PointerEvent) {
        pointers.delete(event.pointerId)
        if (startPoint && scale === 1 && images.length > 1) {
            let dx = event.clientX - startPoint.x
            if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(event.clientY - startPoint.y)) {
                go(dx < 0 ? 1 : -1)
            }
        }
        startPoint = null
    }

    /**
     * Amplía o reduce con la rueda, en el punto del ratón
     */
    function wheel(event: WheelEvent) {
        event.preventDefault()
        zoom(Math.exp(-event.deltaY * 0.002), event.clientX, event.clientY)
    }

    /**
     * Amplía en el punto pulsado, o quita el zoom si ya estaba ampliada
     */
    function doubleClick(event: MouseEvent) {
        if (scale > 1) {
            reset()
        } else {
            zoom(2.5, event.clientX, event.clientY)
        }
    }

    /**
     * Las teclas: ← → pasan de imagen, + y - amplían y reducen, y 0 quita el zoom
     */
    function keyDown(event: KeyboardEvent) {
        if (event.key === 'ArrowLeft' && images.length > 1) {
            go(-1)
        } else if (event.key === 'ArrowRight' && images.length > 1) {
            go(1)
        } else if (event.key === '+' || event.key === '=') {
            zoom(1.5)
        } else if (event.key === '-') {
            zoom(1 / 1.5)
        } else if (event.key === '0') {
            reset()
        }
    }
</script>

<dialog bind:this={dialog} aria-label={`Imagen: ${image.name}`} {onclose} onkeydown={keyDown}
    class="m-0 h-dvh max-h-none w-screen max-w-none flex-col bg-tinta open:flex p-0 text-white backdrop:bg-tinta">
    <div class="flex items-center gap-2 px-3 pt-[max(.75rem,env(safe-area-inset-top))] pb-3 md:px-5">
        <span class="flex min-w-0 grow flex-col">
            <span class="truncate text-sm font-semibold">{image.name}</span>
            {#if images.length > 1}
                <span class="cifra text-xs text-white/70">{index + 1} de {images.length}</span>
            {/if}
        </span>
        <button type="button" class="toque hidden size-10 items-center justify-center rounded-full hover:bg-white/15 md:flex" aria-label="Reducir" onclick={() => zoom(1 / 1.5)}>
            <Icon name="zoomOut" size={20} />
        </button>
        <span class="cifra hidden w-12 text-center text-sm md:block">{Math.round(scale * 100)} %</span>
        <button type="button" class="toque hidden size-10 items-center justify-center rounded-full hover:bg-white/15 md:flex" aria-label="Ampliar" onclick={() => zoom(1.5)}>
            <Icon name="zoomIn" size={20} />
        </button>
        <a class="toque flex size-10 items-center justify-center rounded-full hover:bg-white/15" href={image.src} download={image.name} aria-label={`Descargar ${image.name}`}>
            <Icon name="download" size={20} />
        </a>
        <button type="button" class="toque flex size-10 items-center justify-center rounded-full bg-white/15 hover:bg-white/25" aria-label="Cerrar" onclick={() => dialog.close()}>
            <Icon name="close" size={20} strokeWidth={2.4} />
        </button>
    </div>

    <div bind:this={stage} class={['relative flex min-h-0 grow touch-none items-center justify-center overflow-hidden select-none', scale > 1 ? 'cursor-grab' : 'cursor-zoom-in']}
        role="presentation" onpointerdown={pointerDown} onpointermove={pointerMove} onpointerup={pointerUp} onpointercancel={pointerUp} ondblclick={doubleClick}>
        <img class="max-h-full max-w-full object-contain" style:transform="translate({x}px, {y}px) scale({scale})" src={image.src} alt={image.name} draggable="false">

        {#if images.length > 1}
            <button type="button" class="absolute left-2 flex size-11 items-center justify-center rounded-full bg-tinta/70 hover:bg-tinta md:left-5" aria-label="Imagen anterior"
                onpointerdown={event => event.stopPropagation()} onclick={() => go(-1)}>
                <Icon name="previous" size={22} strokeWidth={2.4} />
            </button>
            <button type="button" class="absolute right-2 flex size-11 items-center justify-center rounded-full bg-tinta/70 hover:bg-tinta md:right-5" aria-label="Imagen siguiente"
                onpointerdown={event => event.stopPropagation()} onclick={() => go(1)}>
                <Icon name="next" size={22} strokeWidth={2.4} />
            </button>
        {/if}
    </div>

    <p class="px-4 pt-2 pb-[max(.75rem,env(safe-area-inset-bottom))] text-center text-xs text-white/70">
        <span class="md:hidden">Pellizca para ampliar y desliza para pasar de imagen</span>
        <span class="hidden md:inline">Rueda o doble clic para ampliar · arrastra para moverla · ← → para pasar de imagen</span>
    </p>
</dialog>
