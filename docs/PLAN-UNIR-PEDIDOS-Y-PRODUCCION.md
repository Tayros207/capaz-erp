# Plan · Unir Pedidos y Producción

**Fecha:** 2026-12-02 · **Estado:** decisiones tomadas (el dueño delegó en quien construye) y **Fase 1 construida, verificada (suite completa en verde) y subida con orden del dueño**. Falta la revisión visual. La base no cambia.

## 1. Objetivo

Cada trabajo se anota **una sola vez, como pedido**. Producción pasa a ser **el taller**: máquinas, mantenimiento y, mientras existan, las órdenes anteriores.

## 2. Qué pasa hoy (leído en `main`, commit `0b8b6b4`)

- Los pedidos (`ordenes.pedidos`) y las órdenes de trabajo (`produccion.ordenes`) no se conocen: ninguno guarda al otro.
- Los dos proponen su cobro en Finanzas (`apps/api/src/modules/registro/consumidores.ts`, orígenes `pedido` y `produccion`). Un trabajo anotado en ambos deja dos cobros por aprobar.
- Pedidos ya tiene ficha de máquina por línea, alta en una hoja con pago, tablero por estado, entregas, guías, enlace de seguimiento, correcciones que ajustan la deuda, IGV opcional y recibe las cotizaciones aceptadas.

### Lo que Producción hace hoy y Pedidos no

| Hueco | Detalle | Se cierra en |
|---|---|---|
| Anular con adelanto | Producción pregunta si el adelanto se devolvió o se retuvo. Pedidos solo pide el motivo y propone anular la deuda; si hay pagos, esa propuesta falla al aprobarla («Anula primero su abono») | Tarea 1 |
| Ver qué hay que hacer | La tarjeta del tablero de Pedidos muestra cliente, total, código y plazo, no el trabajo | Tarea 2 |
| Dictar trabajo y adelanto en una frase | `produccion_orden_crear` recibe el adelanto en la misma instrucción. `pedido_crear` no: el pago lo arma la pantalla con varias herramientas | Tarea 4 |

## 3. Decisiones (tomadas el 2026-12-02)

| # | Decisión | Por qué |
|---|---|---|
| D1 | Queda **Pedidos** como único registro del trabajo | Es el más completo y ahí está el historial cargado de SF |
| D2 | **No** mantener dos registros enlazados | Un módulo no llama a otro: igualar estados pasaría por la bandeja, aprobando cada paso. Además la orden exige un total, así que el dinero seguiría escrito en dos sitios |
| D3 | Las órdenes ya anotadas **se terminan donde están**; no se crean nuevas | No se mueve dinero. Se pasan a Pedidos solo si la Tarea 0 muestra muchas abiertas |
| D4 | Máquinas y mantenimiento **siguen en Producción** | No dependen de Pedidos |
| D5 | Nada se borra | Las órdenes y su historial quedan para consulta y para el precio histórico |

El camino recomendado (Tareas 0, 1, 2, 4, 5 y 6) no necesita migración de base. Si algo llegara a necesitarla, usar la siguiente libre **después de la 0043** (reservada por el módulo MCP).

### Equivalencia de estados

| Orden de trabajo | Pedido |
|---|---|
| pendiente | confirmado |
| en máquina | en proceso |
| listo | listo |
| entregado | entregado |
| anulada | cancelado |

La orden permite volver de «listo» a «pendiente»; el pedido, desde «listo», solo a «en proceso» o «entregado». No se propone cambiarlo.

## 4. Tareas

Tamaños: **P** (1–2 archivos), **M** (3–5), **G** (más de 5).

### Fase 0 · Saber qué hay (sin código)

#### [ ] Tarea 0 · Contar en producción (P)

Consultas de solo lectura en el editor SQL de Neon. **El resultado no se guarda en el repositorio, que es público.**

```sql
-- 0. Control: si sale vacío, el usuario con el que consultas no ve los datos y lo demás no vale.
select tenant_id, count(*) as pedidos from ordenes.pedidos group by 1;
-- 1. Órdenes de trabajo por estado
select tenant_id, estado, count(*), max(creado_en)::date as ultima from produccion.ordenes group by 1, 2 order by 1, 2;
-- 2. Deudas vivas que nacieron de una orden
select tenant_id, estado, count(*), sum(total_centimos - abonado_centimos) / 100.0 as falta_soles
  from registro.deudas where origen_tipo = 'produccion' and estado <> 'anulada' group by 1, 2;
-- 3. Propuestas de órdenes sin resolver en la bandeja
select tenant_id, herramienta, count(*) from core.borradores
  where origen_ref like 'produccion:%' and estado = 'pendiente' group by 1, 2;
-- 4. Qué empresas tienen cada módulo
select tenant_id, modulo, estado from core.empresa_modulos where modulo in ('produccion', 'ordenes') order by 1, 2;
-- 5. Automatizaciones que usen órdenes
select tenant_id, nombre, activa from core.reglas_automaticas
  where archivado_en is null and (disparador::text like '%produccion%' or acciones::text like '%produccion_orden%');
```

- Aceptación: se sabe cuántas órdenes siguen abiertas, si alguna empresa usa Producción sin Pedidos y si hay automatizaciones que dependan de órdenes.
- Regla propuesta: hasta **10 abiertas**, se terminan donde están (D3). Con más, se hace además la Tarea 7.

### Fase 1 · Pedidos cubre lo que falta

#### [x] Tarea 1 · Cancelar un pedido que ya tiene pagos (G)

- Cómo quedó:
  - Si hay pagos, la hoja de cancelar muestra cuánto y pregunta «Se lo devolví» o «Me lo quedo».
  - Retenido: Finanzas propone ajustar la deuda a lo cobrado (`deuda_ajustar`) y queda pagada.
  - Devuelto: Finanzas propone **anotar la salida** del dinero con la fecha en que sale (`movimiento_registrar`) y cerrar la deuda. No se anula el ingreso original: así no cambia la caja de días ya pasados. Cada propuesta se aprueba sola, en cualquier orden.
  - Sin decir qué pasó (asistente o API): no se adivina; queda el aviso en la deuda (`deuda_editar`).
  - Un cobro que seguía solo propuesto (y los ajustes pendientes de correcciones) se retira al cancelar. Antes sobrevivía y permitía crear la deuda de un pedido cancelado.
- Código: `registro/domain/cancelacion-de-pedido.ts`, `registro/consumidores.ts`, `ordenes/herramientas/pedidos-estado.ts`, `ordenes/hoja-cancelar.tsx`; pruebas en `ordenes/herramientas/pedidos-cancelar.int.spec.ts`.
- La decisión D16 (al anular una **deuda** no se pregunta devuelto o retenido) se mantiene: la pregunta vive en el pedido.

#### [x] Tarea 2 · El tablero sirve como pantalla del taller (M)

- Cómo quedó:
  - La tarjeta dice qué trabajo es (primera línea y «+N más») y su material, medida, colores y acabado.
  - Un botón pasa a «en proceso» o marca «listo» sin abrir el pedido. Confirmar y entregar siguen en el menú: no se deshacen.
  - La carga inicial sigue dentro de los topes.
- Código: `pedidos_listar` ahora devuelve `trabajo`; `pantalla-tablero.tsx`.
- **Pendiente: revisión visual a 390 y 1280 px, en claro y oscuro (la hace una persona).**

#### [ ] Tarea 3 · Taller sin precios (G) · **aplazada**: se hará cuando haya una persona concreta que no deba ver importes

- Aceptación: una persona puede ver los trabajos y cambiar su estado sin ver importes ni crear o editar pedidos. El servidor no le envía los importes.
- Antes de construir: ficha corta con los permisos.

**Control 1:** `pnpm check` en verde, prueba manual de cancelar con adelanto y del tablero en el celular. Se sube con orden del dueño.

### Fase 2 · Un solo lugar para anotar

Empieza cuando el módulo MCP ya esté unido a `main`: ambos tocan `core/agente`.

#### [ ] Tarea 4 · El asistente anota todo trabajo como pedido (G)

- Aceptación:
  - «Orden para Cristina: un millar de volantes a 240, adelanto 100» termina en un pedido y el adelanto queda propuesto, no perdido.
  - El asistente no ofrece crear órdenes de trabajo; sí puede consultar las anteriores.
- Archivos: `apps/api/src/core/agente/`, `apps/web/src/core/agente/`, `apps/web/src/app/carcasa/ayuda-de-pantalla-logica.ts`.
- Verificación: pruebas del asistente y una prueba manual con el modelo real.

#### [ ] Tarea 5 · Producción abre en Máquinas (G) · depende de la 2 y la 4

- Aceptación:
  - Producción abre en Máquinas.
  - «Órdenes anteriores» aparece solo si hay alguna y no tiene «Nueva orden»; las abiertas se pueden mover, cobrar y anular.
  - Quien tiene acceso a Pedidos ve el acceso «Trabajos del taller», que lleva al tablero.
- Archivos: `produccion.manifest.ts`, `apps/web/src/modules/produccion/`, la carcasa.
- Verificación: `rutas-de-areas.spec.ts`, `pnpm check`, revisión visual.

#### [ ] Tarea 6 · El servidor ya no crea órdenes (M) · depende de la 5

- Aceptación:
  - No hay forma de crear una orden (pantalla, asistente ni API).
  - Editar, mover, cobrar y anular las abiertas sigue proponiendo en Finanzas como hoy.
- Archivos: `produccion/herramientas/ordenes-escritura.ts`, `contratos/produccion.ts` y las pruebas que hoy crean órdenes con esa herramienta.
- La herramienta y su contrato se retiran en el mismo cambio: el registro valida al arrancar y una pareja incompleta deja caída la API.

**Control 2:** anotar un trabajo por pantalla y por el asistente deja **un solo registro y un solo cobro propuesto**.

### Fase 3 · Solo si hay muchas órdenes abiertas

#### [ ] Tarea 7 · Pasar las órdenes abiertas a pedidos (G) · depende de la 6

- Aceptación:
  - Por defecto solo simula e informa; escribe con `--aplicar`, en una transacción por empresa.
  - Se niega a correr si hay propuestas de órdenes sin resolver en la bandeja.
  - Cada orden abierta pasa a un pedido con serie `OT` y su mismo número, sus líneas con la ficha, el mismo total (sin IGV agregado) y el estado equivalente.
  - La deuda viva pasa a pertenecer al pedido: no se crea otra ni se propone otro cobro.
  - La orden queda anulada con la nota «pasada a Pedidos», sin tocar Finanzas.
  - Correrlo dos veces no duplica nada.
- Verificación: ensayo en una rama de Neon; el total por cobrar es idéntico antes y después. En producción, solo con orden del dueño y respaldo previo.

**Más adelante:** cuando no quede ninguna orden abierta ni deuda viva de una orden, retirar el resto de sus herramientas y consumidores. El historial queda en solo lectura.

## 5. Riesgos

| Riesgo | Impacto | Cómo se evita |
|---|---|---|
| Contar con un usuario que no ve las filas y creer que no hay órdenes | Alto | La consulta 0 es de control |
| Mover mal las deudas en la Tarea 7 | Alto | Ensayo en rama, totales idénticos, respaldo antes |
| Chocar con el módulo MCP | Medio | La Fase 2 empieza después de su unión |
| El asistente pierde el «todo en una frase» | Medio | La Tarea 4 va antes de cerrar el alta |
| Alguien que solo tenía Producción se queda sin poder mover trabajos | Medio | Antes de la Tarea 5, revisar permisos y dar acceso a Pedidos a quien lo necesite |

## 6. Fuera de este plan

- Las dos listas de máquinas (Cotizador y Producción).
- Asignar máquina a un pedido y programar el taller.
- Descontar material del inventario.

## 7. Lo que falta decidir

1. El conteo de la Tarea 0: lo corre el dueño, o autoriza expresamente que se lea producción. Solo hace falta antes de la Tarea 5.
