# Plan · Pagos a proveedores dentro de Dinero

Fecha: 2026-12-15 · Estado: **construido, mezclado en main (PR 1) y aplicado en Neon (2026-12-15); falta la suite completa en la Asus y la revisión visual** · Reemplaza, adaptado a este repo, el «Plan: módulo de pagos dentro del ERP» del 2026-12-14.

## 1. Qué se construye (en sencillo)

Una **bandeja de pagos a proveedores** dentro de Dinero: los pagos se acumulan, se aprueban juntos, se arma un lote, se exporta la lista para el banco, y cuando se paga se marca como pagado con su comprobante. **El sistema prepara y registra; nunca mueve dinero por sí solo ni guarda claves del banco.** Una persona paga en el banco.

Hecho cuando: durante una semana todos los pagos de Atlantisgraf pasan por la bandeja y se paga en uno o dos momentos fijos del día.

## 2. Decisiones del dueño (2026-12-15)

| # | Decisión | Consecuencia |
|---|---|---|
| P1 | **Extender Dinero**, no un módulo aparte | Menos tablas; no se duplica la deuda |
| P2 | **Sin segundo factor por ahora; se diseña para un solo usuario** | El «modo de un solo usuario» existe y es lo que usa Atlantisgraf; el segundo factor queda para después (§9) |
| P3 | **Comprobantes en una tabla**, elegida por quien construye | Tabla dependiente del pago, con el archivo como `data:` de hasta 150 KB (igual que el logo de la empresa); sin almacenamiento externo (regla 14) |

Decisiones tomadas al planear (quien construye; cambiables):

| # | Decisión | Por qué |
|---|---|---|
| D1 | **Un pago es una orden de pago sobre una deuda `por_pagar` que ya existe.** Si no hay deuda, el mismo formulario la crea en la misma operación | Una sola deuda y un solo saldo; Mi día, Antigüedad, Cierre y Caja siguen valiendo |
| D2 | **Marcar «pagado» registra el abono con `registrarAbono`** (el mismo camino de `deuda_abonar`) | El dinero se mueve en un solo lugar |
| D3 | **Estados:** `pendiente`, `aprobado`, `en_lote`, `pagado`, `rechazado`, `anulado`. «Fallido» no es un estado: el pago vuelve a `pendiente` y el evento `fallo` guarda el motivo | Menos estados; el historial lo cuenta todo |
| D4 | **Permisos:** cuatro nuevos en el manifiesto de `registro` (`registro:pagos_programar`, `registro:pagos_aprobar`, `registro:pagos_ejecutar`, `registro:pagos_configurar`), todos en el nivel `completo`. El nivel `lectura` ve la bandeja pero **no** los números de cuenta | El ERP solo tiene niveles `completo` y `lectura` por módulo. Roles más finos (solicitante / aprobador / ejecutor por persona) son un cambio del núcleo: no se hace ahora |
| D5 | **La separación se hace por persona:** quien programa un pago no lo aprueba, y quien aprueba un lote no lo paga si hay otra persona; el **modo de un solo usuario** lo permite | Cumple el espíritu del plan sin roles nuevos |
| D6 | **Modo de un solo usuario:** viene **desactivado** en una empresa nueva; solo lo activa quien tenga `registro:pagos_configurar`, con confirmación y motivo, y queda en el historial. Un aviso fijo lo recuerda en la pantalla. Atlantisgraf lo activa al empezar | Igual que el plan original |
| D7 | **Límites por moneda** (PEN y USD aparte): máximo por pago, máximo por día y desde qué monto se pide segunda aprobación. Valores iniciales bajos: S/ 1 000 por pago, S/ 3 000 por día, segunda aprobación desde S/ 500 (en USD, los mismos números). Subirlos es una acción crítica y queda en el historial | «Límites bajos por defecto» |
| D8 | **Segunda aprobación:** de dos personas distintas. En modo de un solo usuario no se exige (no se puede), pero **el tope por pago y por día sí se cumple siempre** | Evita dejar el módulo bloqueado para una sola persona sin quitar el freno de monto |
| D9 | **Número de cuenta del proveedor cifrado** con el cifrado de `core/conectores` (AES-256-GCM, `CONEXIONES_CLAVE`); en la lista solo se ve banco, tipo y **últimos 4**. El número completo lo ven solo quienes tienen `completo` en Dinero, y cada vez queda registrado | Dato sensible; hoy ese cifrado usa una sola clave: rotarla deja ilegible lo guardado (límite ya conocido en RELEVO) |
| D10 | **Cambiar una cuenta nunca edita la anterior:** se crea otra en estado `pendiente` y no se usa hasta que otra persona la **verifique** (o la misma, en modo de un solo usuario, con confirmación). La anterior pasa a `inactiva` | Es la forma más común de desviar un pago |
| D11 | **Historial inalterable** (`registro.pago_eventos`, solo inserción, con `core.rechazar_cambio`) | Quién, cuándo, de qué estado a cuál, con qué motivo |
| D12 | **«Enviar a pagos» desde Compras ya existe en la práctica:** una compra a crédito o factura genera una deuda por pagar (bandeja de borradores, `compra-a-credito`). Pagos se programa **desde esa deuda** con un botón «Programar pago» | Un módulo no importa a otro (regla 7); nada nuevo en Compras |
| D13 | **Sin avisos por correo** (regla 14: nada de correo sin orden). El aviso al administrador es un renglón en el historial y en la bandeja | Se agrega cuando el dueño autorice un servicio de correo |
| D14 | **Exportación:** CSV ordenado por banco y una vista imprimible. El formato propio de un banco se agrega cuando haya su plantilla | Primero lo que no depende del banco |

## 3. Lo que ya existe y se reutiliza

| Pieza | Dónde | Uso |
|---|---|---|
| Deudas `por_pagar`, abonos, anular | `registro.deudas`, `deuda_abonar`, `registrarAbono` | El pago se apoya aquí (D1, D2) |
| Cuentas de caja y categorías | `registro.cuentas`, `registro.categorias` | De qué cuenta sale el pago |
| Proveedores | `core.clientes` con tipo `proveedor` o `ambos` | Dueño de las cuentas de destino |
| Auditoría de herramientas | `core.auditoria` | Se suma a `pago_eventos` |
| Confirmación de acciones críticas | `criticidad: 'critica'` | Aprobar, cambiar cuenta, exportar, cambiar límites |
| Cifrado | `core/conectores/cifrado.ts` | Número de cuenta |
| Logo como `data:` (≤150 KB) | `core.empresa_config.logo_data_url` | Molde del comprobante |
| Aislamiento por empresa | `tenant_id`, `core.aplicar_aislamiento`, llaves compuestas | Toda tabla nueva |

## 4. Datos · migración `0051`

Esquema `registro`. Toda tabla: `tenant_id`, `unique (tenant_id, id)` si otra la referencia, llaves foráneas compuestas, índices que empiezan por `tenant_id`, `core.aplicar_aislamiento`. Montos en céntimos (`bigint`).

| Tabla | Para qué | Campos clave |
|---|---|---|
| `cuentas_de_proveedor` | Dónde se le paga a cada proveedor | proveedor (→ `core.clientes`), banco (`bcp`, `interbank`, `bbva`, `scotiabank`, `nacion`, `yape`, `plin`, `otro`), tipo de número (`cuenta`, `cci`, `celular`), número cifrado, últimos 4, titular, moneda (PEN/USD), estado (`pendiente`, `verificada`, `inactiva`), creada por, verificada por y cuándo |
| `pagos` | Cada orden de pago | deuda (→ `registro.deudas`), cuenta destino (→ `cuentas_de_proveedor`, opcional hasta aprobar), monto, moneda, concepto, vence en, estado, aprobadores de la ronda (lista de usuarios), lote (opcional), movimiento (cuando se paga), creado por, anulación (cuándo, quién, motivo), motivo de rechazo |
| `lotes_de_pago` | Un grupo de pagos que se paga junto | número (correlativo), fecha, estado (`armado`, `exportado`, `cerrado`, `anulado`), moneda, total, cuenta pagadora (alias, banco, últimos 4), exportado por y cuándo |
| `pago_eventos` | Historial que nadie edita | pago, lote, acción, estado anterior, estado nuevo, usuario, motivo, cuándo |
| `pago_comprobantes` | Factura y comprobante de pago | pago, tipo (`factura`, `comprobante`), número de operación, archivo como `data:` (png, jpeg, webp o pdf; ≤150 000 caracteres), nombre, subido por. Al menos número o archivo |
| `config_de_pagos` | Límites y reglas por empresa **y moneda** | máximo por pago, máximo por día, desde cuánto se pide segunda aprobación, modo de un solo usuario, horarios de pago (texto) |

La fila de configuración se crea sola con los valores de D7 la primera vez que se usa (como los catálogos de Dinero).

## 5. Reglas del servidor (no solo de la pantalla)

1. Monto del pago ≤ saldo de la deuda **menos** lo ya comprometido en otros pagos vivos de esa deuda.
2. Aprobar: monto ≤ máximo por pago; suma de aprobados, en lote y pagados **del día** ≤ máximo por día; el aprobador no es quien programó el pago (salvo modo de un solo usuario); sobre el umbral hacen falta dos aprobadores distintos. Editar un pago borra las aprobaciones de la ronda.
3. La cuenta destino debe ser del mismo proveedor, de la misma moneda y estar `verificada`.
4. Armar lote: solo pagos `aprobado`, de una sola moneda; vuelve a comprobar el máximo por día.
5. Exportar: crítica; solo el número de cuenta de los pagos del lote; deja evento `exportado`.
6. Marcar pagado: pasa por `registrarAbono` (no puede superar el saldo); sube comprobante o número de operación; **fallido** devuelve el pago a `pendiente` y lo saca del lote.
7. Anular: solo desde `pendiente` o `aprobado`, con motivo; nada se borra.
8. **Duplicados:** mismo proveedor, mismo monto y vencimiento a ±3 días avisa antes de crear; se confirma para seguir.
9. Cada cambio de estado escribe un evento en la misma transacción.

## 6. Herramientas (todas pasan por `ejecutar()`)

`cuentas_proveedor_listar`, `cuenta_proveedor_guardar` (crítica), `cuenta_proveedor_verificar` (crítica), `cuenta_proveedor_desactivar`, `cuenta_proveedor_ver_numero` (deja evento), `pagos_listar`, `pago_ver`, `pago_programar`, `pago_editar`, `pago_anular`, `pagos_aprobar` (crítica, en lote), `pagos_rechazar` (en lote, con motivo), `lote_armar`, `lote_exportar` (crítica), `lote_sacar_pago`, `lote_anular`, `pago_marcar_pagado` (mueve dinero), `pago_marcar_fallido`, `pago_comprobante_subir`, `pagos_resumen`, `pagos_historial`, `pagos_config_ver`, `pagos_config_cambiar` (crítica).

## 7. Pantallas · `/m/registro/pagos` (celular primero)

- **Por pagar → «Programar pago»** en cada deuda por pagar.
- **Pagos**: pestañas *Por aprobar*, *Aprobados*, *Lotes*, *Pagados*; filtros por estado, proveedor y fecha; aprobar y rechazar varios a la vez.
- **Lote**: armar con lo aprobado, ver total, exportar CSV, vista imprimible, marcar pagado uno por uno con comprobante o fallido con motivo.
- **Proveedores y cuentas**: cuentas de cada proveedor, verificar la nueva.
- **Resumen y historial**: pendiente, pagado hoy y esta semana, por categoría, y quién aprobó cada cosa.
- **Ajustes de pagos**: límites por moneda, modo de un solo usuario con su aviso permanente, horarios.

## 8. Etapas y «hecho cuando»

| Etapa | Qué | Hecho cuando |
|---|---|---|
| P1 · Datos | Migración `0051`, esquema, contratos, aislamiento | Migra en limpio y dos veces; prueba de aislamiento con dos empresas |
| P2 · Núcleo | Dominio (límites, duplicados, doble aprobación), cuentas, programar, aprobar, rechazar, anular, config | Un pago sobre el límite no se aprueba; el creador no aprueba; el modo de un solo usuario lo permite; todo deja evento |
| P3 · Lotes | Armar, exportar, pagado, fallido, comprobantes, resumen e historial | Se paga un lote de prueba, el abono baja la deuda y el total del lote cuadra |
| P4 · Pantallas | Las de la §7 | Revisión visual a 390 y 1280 px (la hace una persona) |

Cada etapa cierra con `pnpm check` en verde.

## 9. Lo que no entra ahora

- **Segundo factor** de autenticación (P2). Cuando se haga: TOTP de Better Auth, que cambia tablas de autenticación; los códigos por correo o SMS necesitan servicio externo.
- Roles finos por persona (D4).
- Alertas por correo (D13) y almacenamiento externo de archivos grandes.
- Conexión directa con el banco o Yape, lectura de facturas con IA, conciliación con el extracto, pagos a clientes.
- Acceso temporal del equipo de Datayros: la plataforma ya no ve estas tablas porque no se agregan a su lista (`PERMITIDO`).
- Revisión de la ley de datos personales (29733) antes de ofrecerlo a terceros.

## 10. Pruebas

Unitarias del dominio (montos, límites, duplicados, doble aprobación, cuenta no verificada). De integración con **dos empresas**: una no ve, aprueba, exporta ni anula nada de la otra, ni cambiando el identificador; permisos de lectura sin números de cuenta; el evento no se puede modificar; pagar baja el saldo de la deuda; fallido devuelve a pendiente.

## 11. Decisiones de la etapa P3 (lotes, pagado, comprobantes, resumen)

Tomadas al construir (quien construye; cambiables). Herramientas: `lote_armar`, `lote_exportar`, `lote_ver`, `lotes_listar`, `lote_sacar_pago`, `lote_anular`, `pago_marcar_pagado`, `pago_marcar_fallido`, `pago_comprobante_subir`, `pago_comprobantes_ver`, `pagos_resumen`, `pagos_historial`.

| # | Decisión | Por qué |
|---|---|---|
| L1 | **El tope por día del lote se mide por el día en que sale** (el día del lote): el total del lote más lo que ya sale ese día por otros lotes vivos (en lote o pagado, sin contar lotes anulados) no puede pasar el máximo por día de la moneda. Además de la comprobación de la aprobación, que sigue igual | Un lote junta pagos aprobados en días distintos; lo que importa al banco es cuánto sale de una vez |
| L2 | **Armar es todo o nada**: si un pago no está aprobado, su cuenta ya no está verificada o su deuda ya no está abierta, no se arma nada y el mensaje nombra cada pago con su problema | Un lote a medias confunde a quien paga |
| L3 | **La cuenta pagadora del lote** guarda solo alias, banco y las últimas 4 cifras. El alias no admite 8 o más cifras seguidas (para que nadie pegue un número completo). La cuenta de Dinero (`cuentaId`) de la que sale el dinero es opcional; sin ella, al pagar se usa la principal | Nunca números completos ni claves del banco |
| L4 | **Exportar** es crítica, solo por la pantalla (canal `ui`) y el asistente no puede usarla; descifra solo los números de las cuentas de ese lote; vuelve a comprobar cuenta y deuda de cada pago; deja un hecho `exportado` del lote y uno por pago; se puede repetir. El CSV va en UTF-8 sin marca de orden de bytes, con líneas CRLF, ordenado por banco, montos con punto decimal exacto; las comillas se duplican y lo que empieza con `=`, `+`, `-`, `@`, tabulación o retorno de carro lleva una comilla simple delante | Dato sensible y seguridad de la hoja de cálculo |
| L5 | **Un lote sin pagos por pagar se cierra solo** si tiene pagados, y **se anula solo** si quedó vacío (todos sacados o fallidos). El total del lote se recalcula cada vez que un pago sale | Evita lotes zombis |
| L6 | **Quien aprobó un pago no lo marca pagado** (D5), salvo en el modo de un solo usuario | Cumple el espíritu de la separación de funciones |
| L7 | **Marcar pagado** exige número de operación, archivo o ambos; guarda un comprobante de tipo `comprobante`; el abono lleva fecha (no futura), medio de pago y cuenta; y es idempotente con `Idempotency-Key` como `deuda_abonar`. Si alguien abonó la deuda por otro lado y el saldo ya no alcanza, no se paga: el pago nunca supera el saldo | D2 |
| L8 | **Comprobantes:** lo ve quien tiene `registro:ver` (tipo, número, nombre y tipo de archivo, quién y cuándo); **el contenido del archivo** solo se entrega con `incluirArchivo: true` a quien tiene `registro:pagos_ejecutar` o `registro:pagos_aprobar`. Subir es de `registro:pagos_ejecutar`. Además del formato y los 150 000 caracteres, se comprueba que los primeros bytes del archivo sean de verdad de ese tipo (PNG, JPEG, WebP o PDF) | Un voucher o una factura es información de la empresa; evita archivos que mienten |
| L9 | **Resumen:** «pagado hoy» y «esta semana» usan el día local de la empresa de cuando se marcó pagado (la semana va de lunes a hoy); solo cuentan los pagos cuyo movimiento sigue vigente. Las deudas no llevan categoría: el gasto por categoría usa la categoría del movimiento del pago (hoy «Pagos», salvo que alguien la corrija) | Las deudas no tienen categoría en el esquema |
| L10 | **Historial:** lo ve quien tiene `registro:pagos_aprobar` (los dos permisos, aprobar y configurar, están en el mismo nivel `completo`). El filtro por persona se llama `hechoPor` porque `usuarioId` no puede ser argumento de una herramienta | Regla 4 |

Límite conocido: si alguien anula a mano el movimiento de un pago pagado (`movimiento_anular`), el saldo de la deuda vuelve pero el pago sigue «pagado» (el resumen ya no lo cuenta). Falta decidir si anular ese movimiento debe devolver el pago a otro estado.
