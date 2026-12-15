# Plan · Tablero de trabajo (producción y apuntes)

Fecha: 2026-12-15 · Estado: **construido, mezclado en main (PR 1) y aplicado en Neon (2026-12-15); falta la suite completa en la Asus y la revisión visual** · Reemplaza, adaptado a este repo, el «Plan: tablero de trabajos y pendientes» del 2026-12-14.

## 1. Qué se construye (en sencillo)

Un **tablero de trabajo** que a la vez es el tablero de producción y una agenda diaria y semanal de apuntes:

1. **Producción:** los pedidos abiertos en columnas por **etapa** de producción (diseño, prueba de color, impresión, acabado…). Es el tablero «Por estado» de Pedidos, mejorado.
2. **Semana y Hoy:** una agenda por días donde aparecen juntos **lo que el ERP ya sabe** (entregas, cobros, pagos, llamadas) y **los apuntes propios** que alguien anota («comprar cartulina», «revisar prueba de color»).

Hecho cuando: durante una semana el equipo abre «Hoy» cada mañana y ningún trabajo del día se maneja solo en papel o de memoria.

## 2. Decisiones del dueño (2026-12-15)

| # | Decisión | Consecuencia |
|---|---|---|
| T1 | **Sí a un campo de etapa en Pedidos** | Los estados del pedido son seis y fijos (`borrador`, `confirmado`, `en_proceso`, `listo`, `entregado`, `cancelado`); las etapas finas viven aparte y cada una pertenece a un estado |
| T2 | **Mejorar el tablero de Pedidos que ya existe**, no construir otro | Hereda arrastre, color de plazo, permisos y el servicio `pedido_cambiar_estado` |
| T3 | **El tablero también es un espacio de apuntes** tipo agenda diaria o semanal, con resúmenes del ERP y apuntes propios juntos | Apuntes nuevos en `core` y una vista «Semana» y «Hoy» que mezcla ambas fuentes |

Decisiones tomadas al planear (cambiables):

| # | Decisión | Por qué |
|---|---|---|
| D1 | **La fecha manda en los apuntes:** no hay «columna» guardada; las columnas del tablero libre salen de la fecha (`dia`) y de si está hecho. Arrastrar un apunte a otro día cambia su fecha | Una sola verdad; «atrasado» y «hoy» se calculan siempre con la zona de la empresa |
| D2 | **Etapas por empresa**, cada una asociada a un estado de pedido. Mover un pedido a una etapa de otro estado pasa por `pedido_cambiar_estado` (mismas reglas, mismo historial); mover entre etapas del mismo estado solo cambia la etapa | La orden manda; nada escribe directo en el pedido |
| D3 | **Etapas por defecto** (editables): `confirmado` → *Por empezar*; `en_proceso` → *Diseño*, *Prueba de color*, *Impresión*, *Acabado*; `listo` → *Listo para entregar*; `entregado` → *Entregado* (se muestra los últimos 7 días). Las etapas reales de Atlantisgraf las pone el dueño en Ajustes | Se crean solas la primera vez, como los catálogos de Dinero |
| D4 | **Un pedido sin etapa** cae en la primera etapa de su estado; así ninguno desaparece | Sustituye a «Sin asignar» |
| D5 | **Quién mueve:** el que ya tiene `ordenes:editar`. Configurar etapas: nuevo permiso `ordenes:configurar` | Reutiliza permisos; sin sistema paralelo |
| D6 | **Apuntes visibles para toda la empresa** (campo `visibilidad` desde ya, con un solo valor: `empresa`). La pantalla avisa: no anotar claves ni datos bancarios | Restringir por persona después no cambia la estructura |
| D7 | **Los apuntes no se borran:** se archivan; solo archiva quien lo creó o un administrador | |
| D8 | **Pasos dentro del apunte** como lista (máximo 20), no como tabla aparte | Menos tablas |
| D9 | **Enlace** de un apunte a un pedido, cliente o pago: tipo + id, sin llave foránea (el apunte vive en `core`, que no conoce los módulos) | Regla 7 |
| D10 | **Sin tiempo real:** se refresca cada pocos segundos y al volver a la pestaña (consultas de la web) | Sin dependencias nuevas |
| D11 | **Lo del ERP en la agenda se lee desde la web** llamando a las herramientas por nombre, como ya hace `core/agenda`. Los apuntes entran como una clase más de evento | Un módulo no importa a otro |
| D12 | **Zona horaria y «hoy»:** los de `core.empresa_config` y `hoyDeLaEmpresa`; no se crea tabla de configuración aparte | Ya existe |

Decisiones al construir el servidor (T1 a T3, 2026-12-15; cambiables):

| # | Decisión | Por qué |
|---|---|---|
| S1 | **Archivar una etapa** pasa sus pedidos abiertos (los de esa etapa y, si era la primera, los que no tenían etapa) a la primera etapa que queda de su estado, con un evento `etapa` por pedido. **Nunca se archiva la única etapa activa de un estado** | Ningún pedido pierde su columna y el tablero no puede quedar sin ella |
| S2 | **El estado de una etapa no se cambia** después de crearla; se crea otra y se archiva la vieja | Los pedidos que están en ella dejarían de corresponder |
| S3 | **La etapa va con el estado**: al cambiar el estado de un pedido por cualquier camino (`actualizarPedido`) la etapa guardada se limpia y el pedido queda en la primera de su estado nuevo (D4). `pedido_cambiar_etapa` entre estados usa `avanzarEstado`, el mismo camino de `pedido_cambiar_estado` | Una sola puerta para escribir el estado |
| S4 | **Un pedido entregado no cambia de etapa** dentro de su estado; sí un pedido que pasa a «entregado» al llegar a su etapa | Entregado es el final |
| S5 | **Las etapas de partida las crea quien las pida primero**, aunque solo tenga lectura, si el módulo de pedidos está activo para la empresa | Una empresa sin etapas no puede quedar sin tablero |
| S6 | **Permisos de la agenda:** `agenda:ver` lo tiene toda persona de la empresa; `agenda:editar` los administradores y todo miembro con escritura en algún módulo (igual que `clientes:editar`). Configurar etapas: `ordenes:configurar` (solo con acceso completo a Pedidos) | Cualquiera que pueda trabajar puede anotar |
| S7 | **El asistente propone, no ejecuta:** las herramientas de etapas y de apuntes que escriben están en `SIEMPRE_PERSONA` | Mover una tarjeta cambia el estado del pedido |
| S8 | `apunte_editar` no cambia el día ni el lugar: eso es `apunte_mover`. Un apunte entre dos vecinos toma el punto medio; si ya no cabe un número, se renumera ese día | Un solo camino para la fecha |

## 3. Lo que ya existe y se reutiliza

| Pieza | Dónde |
|---|---|
| Tablero por estado con arrastre, color de plazo y avance de un toque | `apps/web/src/modules/ordenes/pantalla-tablero.tsx`, `shared/ui/tablero.tsx`, `use-arrastre.ts` |
| Cambiar el estado de un pedido, con sus reglas e historial | `pedido_cambiar_estado`, `ordenes.pedido_eventos` |
| `responsable_id` y `entrega_el` en el pedido | `ordenes.pedidos` |
| Agenda por mes con entregas, cobros, pagos y llamadas | `apps/web/src/core/agenda/` |
| Zona horaria de la empresa | `core/empresas/hoy.ts` |
| Historial que nadie edita | patrón `pedido_eventos` con `core.rechazar_cambio` |

## 4. Datos · migración `0052`

| Tabla | Para qué | Campos clave |
|---|---|---|
| `ordenes.pedido_etapas` | Etapas de producción de cada empresa | nombre, estado asociado (`confirmado`, `en_proceso`, `listo`, `entregado`), posición, activa |
| `ordenes.pedidos` (columna nueva) | Etapa actual | `etapa_id` opcional, llave compuesta a `pedido_etapas` |
| `core.apuntes` | Apuntes propios | título (≤200), detalle (≤2 000), día (opcional), responsable, etiqueta (≤30), pasos (lista de texto y hecho, ≤20), enlace (tipo y id), posición, visibilidad, hecho en y por, archivado en y por, creado por |
| `core.apunte_eventos` | Historial que nadie edita | apunte, acción (`creado`, `editado`, `movido`, `hecho`, `reabierto`, `archivado`), día anterior y nuevo, usuario, cuándo |

El tipo de evento de pedido para el cambio de etapa se agrega a `ordenes.pedido_eventos` (revisar su restricción).

## 5. Reglas del servidor

1. Mover un pedido a otra etapa: valida permiso, que la etapa esté activa y, si cambia de estado, usa las mismas reglas de `pedido_cambiar_estado` (retroceso de un paso, entregado final, borrador sin tablero). Si se rechaza, la tarjeta vuelve y se muestra el motivo.
2. Dos personas moviendo la misma tarjeta: gana el último; el otro ve un aviso con la tarjeta ya actualizada (la versión del pedido ya lo controla).
3. Un apunte entre otros dos: la posición se calcula entre vecinas sin renumerar todo.
4. Largos máximos de título, detalle, etiqueta y pasos validados en el servidor; todo texto se muestra como texto (React escapa), nunca como HTML.
5. «Pasar lo no terminado a mañana»: los apuntes de hoy y atrasados sin hacer pasan a mañana, todos en una operación, con evento `movido`.
6. «Hoy»: entregas con fecha de hoy y atrasadas (abiertas, no entregadas), apuntes con fecha de hoy y atrasados sin hacer, filtro «mis cosas» (responsable = yo).

## 6. Herramientas

Pedidos (módulo `ordenes`): `pedido_etapas_listar`, `pedido_etapa_guardar` (crea o edita), `pedido_etapa_archivar`, `pedido_cambiar_etapa`.
Núcleo: `apuntes_listar`, `apunte_crear`, `apunte_editar`, `apunte_mover`, `apunte_hecho`, `apunte_archivar`, `apuntes_pasar_a_manana`, `apunte_historial`.

## 7. Pantallas

- **Producción** (`/m/ordenes/tablero`, mejorada): columnas por etapa agrupadas por estado, responsable y filtros (responsable, cliente, fecha de entrega), arrastre entre etapas.
- **Tablero de trabajo** (`/agenda` ampliada o ruta hermana): pestañas **Hoy**, **Semana** (lunes a sábado) y **Sin fecha**. Cada tarjeta dice de dónde viene (entrega, cobro, pago, llamada o apunte); las del ERP abren su pantalla y las de apuntes se editan ahí mismo. Alta con una línea y Enter.
- **Ajustes de etapas** (para quien tiene `ordenes:configurar`): crear, renombrar, ordenar, archivar, asociar a un estado.

## 8. Etapas y «hecho cuando»

| Etapa | Qué | Hecho cuando |
|---|---|---|
| T1 · Datos | Migración `0052`, esquema, contratos, aislamiento | Migra en limpio y dos veces; aislamiento con dos empresas |
| T2 · Etapas | Herramientas de etapas, mover por etapa, etapas por defecto | Mover un pedido de etapa o de estado respeta las reglas y deja evento |
| T3 · Apuntes | Herramientas de apuntes, historial, pasar a mañana | Cargar apuntes, moverlos, archivar (solo el creador o un admin) |
| T4 · Pantallas | Producción mejorada, Hoy / Semana / Sin fecha, ajustes de etapas | Revisión visual a 390 y 1280 px (la hace una persona) |

## 9. Lo que no entra ahora

Avisos por WhatsApp o correo, apuntes que se repiten, visibilidad por persona o equipo, tiempo real, crear pedidos desde el tablero, reportes de tiempo por etapa, y «Crear pago pendiente» desde un apunte (cuando exista la bandeja de pagos, se agrega como enlace).

## 10. Pruebas

Unitarias: posición entre vecinas, día/atrasado en zona horaria (entrega a las 23:59, sin fecha, cambio de día), reglas de etapa. Integración con **dos empresas**: una no ve ni mueve nada de la otra; sin `ordenes:editar` no se mueve una tarjeta; archivar solo el creador o un administrador; el evento no se puede modificar; un pedido sin etapa aparece en la primera de su estado.
