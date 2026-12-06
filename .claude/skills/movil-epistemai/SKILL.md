---
name: movil-epistemai
description: Reglas para que el portal Epistemai sea cómodo en el teléfono, no solo que quepa. Úsala siempre que crees o cambies un componente .svelte o .astro, una vista (page.astro), Layout.astro o global.css. Va junto a diseno-epistemai.
---

# Móvil

El portal se usa mucho desde el teléfono, con una mano: para consultar un documento en el momento o apuntar algo nuevo. Una pantalla está bien en móvil cuando se lee sin ampliar, todo se pulsa con el pulgar sin fallar y no hay que desplazarse de lado.

## Reglas

- **Primero el teléfono.** Las clases sin prefijo son para el teléfono y `md:` cambia lo del escritorio.
- **Una columna.** En el teléfono todo va apilado; se reparte en columnas en pantallas más anchas. La lista de documentos y el documento abierto van en pantallas distintas.
- **Nada se sale por los lados.** Sin anchos fijos grandes, y los textos largos se parten. Las tablas y los bloques de código de un documento se desplazan dentro de su caja.
- **Se pulsa con el dedo.** Todo lo que se pulsa mide al menos 44×44px y no queda pegado a lo de al lado. Si algo tiene que verse pequeño, la clase `toque` le da esa zona sin cambiar su aspecto.
- **Nada depende del ratón.** Ninguna acción ni dato aparece solo al pasar por encima.
- **Compacto, pero legible.** Títulos, cifras grandes, rellenos y huecos pueden ser más pequeños que en el escritorio, sin que haya que ampliar para leer. El cuerpo de un documento no baja de 16px.
- **El teclado justo.** Cada campo saca el teclado que le toca (números, correo, búsqueda…) y se rellena solo cuando ayuda.
- **Lo importante, a mano.** La acción principal, grande y fácil de alcanzar; en un formulario largo o en el editor, Guardar siempre a la vista.
- **Filas que caben.** Si una fila no cabe a lo ancho, se parte en dos líneas: arriba lo que identifica y abajo los datos y las acciones.

## Comprobación

En un teléfono de 375px y en el escritorio:

- [ ] La página no se desplaza de lado.
- [ ] Todo lo que se pulsa se acierta con el dedo.
- [ ] Cada campo saca el teclado que le toca.
- [ ] Nada depende del hover.
- [ ] Se lee sin ampliar.
- [ ] En el escritorio se ve como dice diseno-epistemai.
