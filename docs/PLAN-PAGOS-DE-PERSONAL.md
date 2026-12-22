# Plan · Pagos al personal (descuentos, adelantos que se descuentan solos, pagado y fecha de pago)

Fecha: 2026-12-22 · Estado: **fases 1 y 2 construidas (migraciones `0055` y `0056`), sin publicar; fase 3 sin empezar** — ver §5 · Para: Moisés (decide) y quien construya.

Pedido del dueño, textual: «ahora en personal tiene que haber descuentos, adelantos y cancelado, fecha de cancelación y más cosas; eso también ve, analiza y que sea súper profesional».

Cómo se leyó: «cancelado» = **pagado** (no anulado) y «fecha de cancelación» = **el día en que se le pagó al trabajador**. Ojo con la palabra: en este mismo ERP un pedido «cancelado» es un pedido anulado, y en Dinero la «constancia de cancelación» es la de una deuda pagada. Por eso en pantalla se propone decir «Pagado» y «Fecha de pago» (decisión D3).

---

## 1. Qué hay hoy de verdad

Leído en el código el 2026-12-22 (rama `main`).

### 1.1 Datos (esquema `personal`, migraciones `0019` y `0028`)

| Tabla | Qué guarda | Lo que importa para este plan |
|---|---|---|
| `colaboradores` | Nombre, documento, teléfono, cargo, cuenta de usuario (si tiene), fecha de ingreso, sucursal, archivado | **No tiene sueldo ni cada cuánto se le paga** |
| `asistencias` | Una fila por persona y día: presente, tardanza, falta, permiso, descanso; entrada y salida | Sirve para mostrar faltas del período; hoy no se usa para nada de dinero |
| `adelantos` | Código `ADE-año-número`, persona, monto, fecha, motivo, estado `registrado` o `anulado` | **No sabe si ya se descontó**, no tiene cuotas ni medio de pago. Solo inserción: la base únicamente deja cambiar las columnas de anulación |
| `contratos` | Tipo (indeterminado, plazo fijo, locación, prácticas), fechas, **remuneración mensual**, jornada | Es el único sitio con un sueldo. Uno vigente por persona. No dice si se paga por semana, quincena o mes |
| `vacaciones` | Solicitudes y saldo | No toca dinero. El saldo usa 30 días por año «como referencia, no asesoría legal» (así lo dice el código) |

No existe nada de: pago al trabajador, descuentos, estado pendiente/pagado, fecha de pago, constancia.

### 1.2 Herramientas (21)

Colaboradores (crear, editar, archivar, restaurar, listar, ver) · asistencia (marcar, corregir, listar) · **adelantos (`adelanto_registrar`, `adelanto_anular`, `adelantos_listar`)** · `personal_resumen` · contratos (crear, terminar, listar) · vacaciones (solicitar, resolver, anular, listar, saldo).

### 1.3 Pantallas (`/m/personal/…`)

Colaboradores y ficha (datos, asistencia reciente, adelantos recientes con un total) · Asistencia del día · Adelantos (lista y alta) · Vacaciones · Contratos. La barra interna del módulo (`marco.tsx`) solo enlaza las tres primeras: **no se encontró ningún enlace a Vacaciones ni a Contratos**; las rutas existen, pero hoy se llega escribiendo la dirección (hueco H6).

### 1.4 Permisos y privacidad

- Permisos del manifiesto: `personal:ver`, `:editar`, `:adelantos`, `:anular`, `:contratos`, `:aprobar`. El ERP solo tiene dos niveles por módulo: **completo** (todos) y **lectura** (solo `personal:ver`). Dueño y administradores tienen siempre completo.
- La remuneración del contrato exige `personal:contratos`, o sea, nivel completo. **Consecuencia:** quien necesita nivel completo para marcar la asistencia también ve los sueldos. No hay término medio.
- Los adelantos se listan con `personal:ver`: **quien tiene solo lectura ve cuánto se le adelantó a cada persona.**
- El alcance «propios» en adelantos significa «los que registré yo», no «los míos como trabajador».
- La auditoría y los eventos no llevan nombres ni documentos. La de contratos tampoco lleva montos; la de adelantos sí lleva el monto.

### 1.5 Relación con Dinero (módulo `registro`): ¿un adelanto mueve caja?

**No directamente.** `adelanto_registrar` solo escribe en `personal.adelantos` y emite el evento `adelanto.registrado`. Dinero lo escucha (`registro/consumidores.ts`, `registroAdelantoRegistrado`) y **deja un borrador en la bandeja**: un egreso en la categoría «Sueldos», descripción «Adelanto de sueldo», efectivo, cuenta principal. La caja baja **solo cuando una persona aprueba ese borrador**. Es la regla R5 del sistema: un módulo nunca escribe dinero en otro; propone y una persona confirma.

Huecos encontrados:

| # | Hueco | Efecto |
|---|---|---|
| H1 | Nadie escucha `adelanto.anulado` | Si se anula un adelanto, su egreso (o su borrador) **se queda** en Dinero |
| H2 | El adelanto no guarda medio de pago | El borrador siempre sale como efectivo de la cuenta principal |
| H3 | Si el borrador se descarta, queda un adelanto sin egreso y nada lo avisa | Caja y Personal pueden no cuadrar |
| H4 | El adelanto nunca «se cierra» | No se sabe qué adelantos ya se cobraron; la cuenta se lleva de memoria o en papel |
| H5 | El texto del manifiesto y `FICHAS-OLA-3.md` dicen «sin planilla»; `PROPUESTA-DE-MEJORAS.md` (C-H1) ya proponía una «liquidación simple del pago» | Este plan es esa propuesta, ampliada |
| H6 | La barra de Personal tiene sus tres enlaces escritos a mano; los demás módulos la arman con las secciones del manifiesto (`seccionesDe`) | Vacaciones y Contratos (donde está el sueldo) no tienen enlace |

---

## 2. Qué falta

### 2.1 Imprescindible (sin esto no sirve)

1. **Saber cuánto gana cada uno y cada cuánto se le paga** (semana, quincena o mes), dicho como lo dice el dueño: «a Luis le pago S/ 350 a la semana».
2. **Un pago por persona y período** con su cuenta a la vista: lo que le toca, más extras, menos descuentos, igual a lo que se le entrega.
3. **Estado «por pagar» o «pagado»**, con **fecha de pago**, **medio** (efectivo, Yape, Plin, transferencia) y número de operación si no fue efectivo.
4. **Adelantos que se descuentan solos:** al preparar el pago aparecen ya restados; cada adelanto muestra cuánto falta por descontar.
5. **Adelantos en cuotas:** «S/ 600, a S/ 150 por pago».
6. **Otros descuentos y extras** puestos a mano: falta, tardanza, daño o pérdida, retención que indique el contador; bono, horas extra, movilidad.
7. **Constancia imprimible** del pago, con el detalle y espacio para la firma del trabajador; también como imagen para enviarla.
8. **Historial por trabajador:** sus pagos, sus adelantos y cuánto debe todavía.
9. **Corregir con rastro:** un pago hecho no se edita ni se borra; se anula con motivo y se hace otro que queda enlazado al anterior.
10. **Que Dinero se entere:** el pago propone su egreso; anular un pago o un adelanto propone deshacer el egreso (cierra H1).
11. **Privacidad:** los pagos y sueldos no los ve quien solo tiene lectura; nada de montos en la auditoría ni nombres en los eventos.
12. **Arranque limpio:** decidir qué pasa con los adelantos ya registrados antes de que exista esto (si no, todos aparecerían como «por descontar»).

### 2.2 Puede esperar

- Pagar a varios de un toque y un solo paso en la bandeja de Dinero.
- Pagos sueltos fuera de período (un bono, lo que el dueño decida dar en julio o diciembre, el último pago de alguien que se va, como monto libre).
- Cambiar la cuota de un adelanto ya dado, pausar un descuento, registrar que el trabajador devolvió en efectivo.
- Descuento **sugerido** por faltas o tardanzas (hoy se muestran las faltas y el monto se escribe a mano).
- Foto del comprobante (Yape o transferencia) pegada al pago.
- Resumen del mes y exportación a CSV para el contador.
- Aviso de «hoy toca pagar» en Mi día.
- Que cada trabajador vea sus propios pagos con su cuenta y marque «recibí».
- Roles más finos (encargado que marca asistencia sin ver sueldos, si se abre el acceso).
- Pago por destajo o por trabajo hecho (enlazado a Producción).
- Datos de cobro del trabajador (número de Yape o de cuenta), cifrados.

### 2.3 Dónde está el límite: esto **no** es una planilla legal

Este plan lleva la **cuenta interna** de lo que el negocio le paga a su gente. **No** calcula AFP, ONP, EsSalud, CTS, gratificaciones, renta de quinta, horas extra con sobretasa ni liquidación de beneficios; **no** emite boleta de pago ni arma T-Registro o PLAME. Si el negocio tiene gente en planilla, esos números los da el contador y aquí se anotan como una línea más («Retención indicada por el contador: S/ …»). El sistema no los calcula ni los valida.

Lo que sí se verificó, porque el diseño lo roza:

| Tema | Qué dice la fuente | Consecuencia en el diseño |
|---|---|---|
| Boleta de pago | D.S. 009-2011-TR, que modifica el D.S. 001-98-TR: «La boleta de pago será entregada al trabajador a más tardar el tercer día hábil siguiente a la fecha de pago» (art. 19) y «contiene los mismos datos que figuran en las correspondientes planillas» (art. 18). [Texto leído en la copia del Congreso](https://www2.congreso.gob.pe/sicr/cendocbib/con4_uibd.nsf/53C9CD4BE6E8141F05257E270074BD81/$FILE/3_DECRETO_SUPREMO_009_23_07_2011.pdf) | La hoja de Capaz se llama **«Constancia de pago»** y lleva fijo «Documento interno. No es boleta de pago». No se le pone el nombre «boleta» |
| Cómo se prueba el pago | Mismo decreto, art. 18: el pago «se acredita con la boleta de pago firmada por el trabajador o con la constancia respectiva»; con banco, con la constancia de depósito a nombre del trabajador. Art. 19: la carga de la prueba es del empleador | La constancia lleva línea de firma («Recibí conforme») y el pago guarda medio y número de operación. **No se afirma** que la constancia de Capaz baste ante una inspección: eso lo dice el contador |
| Pago por billetera digital | D.S. 011-2026-EF (El Peruano, 2026-02-06) cambió el art. 18: el trabajador elige la entidad donde cobra. [Norma en El Peruano](https://busquedas.elperuano.pe/dispositivo/NL/2484490-1) · [nota de El Peruano, 2026-02-16](https://www.elperuano.pe/noticia/289290-billetera-digital-nueva-opcion-para-el-pago-de-haberes-a-trabajadores). Leído en resumen, no artículo por artículo: **confirmar el texto vigente** | Yape y Plin van como medios de pago. Ninguna regla del sistema depende de esta norma |
| Planilla electrónica | SUNAT: el empleador debe inscribirse e inscribir a sus trabajadores en el T-Registro. [Orientación SUNAT](https://orientacion.sunat.gob.pe/03-obligaciones-del-empleador-t-registro) (página sin fecha) | Fuera de alcance. **Pendiente de confirmar con el contador** si Atlantisgraf está obligado y cómo lo cumple hoy |
| Tope y permiso para descontar del sueldo | **No se encontró fuente oficial.** Sitios no oficiales hablan de autorización escrita del trabajador y de topes | **Pendiente de confirmar.** El sistema no pone ningún tope «legal»; solo impide que el pago quede en negativo. La firma en la constancia deja a la vista cada descuento |
| Días de vacaciones | El código ya usa 30 por año «como referencia» | No se toca. **Pendiente de confirmar** si es la cifra del régimen de la empresa |

---

## 3. Diseño

### 3.1 Decisiones de quien construye (cambiables)

| # | Decisión | Por qué |
|---|---|---|
| C1 | **Todo vive en el módulo Personal.** Dinero solo se entera por eventos y propone su egreso en la bandeja | Regla 7 (un módulo no importa a otro) y R5 (el dinero lo confirma una persona) |
| C2 | **«Cómo se le paga» es una tabla nueva y chica** (`acuerdos_de_pago`): monto por período, cada cuánto y medio habitual. No se estira `contratos` | Un aumento no es «terminar un contrato». Muchos trabajadores no tienen contrato registrado. El contrato sigue siendo el papel; el pago sale del acuerdo. Si no hay acuerdo y sí contrato mensual, se sugiere ese monto |
| C3 | **El monto se guarda por período, sin dividir** («S/ 350 por semana») | Así lo piensa el dueño. Evita reglas de prorrateo que no son nuestras. Si alguien entró a mitad de período, el monto se corrige a mano |
| C4 | **Un pago y sus líneas son de solo inserción.** Cambiar un pago por pagar = descartarlo y crear otro; corregir uno pagado = anularlo con motivo y crear otro enlazado (`reemplaza_a`) | Mismo patrón que movimientos y adelantos (ADR-012). El rastro sale solo, sin tabla de historial aparte |
| C5 | **El número (`PP-2026-0001`) se toma al pagar**, no al preparar | Los pagos descartados no gastan números. `PAG-` ya es de los pagos a proveedores |
| C6 | **El saldo de un adelanto se calcula**, no se guarda: monto menos lo descontado en pagos no anulados | Una sola verdad. Anular un pago devuelve el saldo sin tocar nada. Se bloquean las filas del adelanto al preparar y al pagar para que dos pagos no descuenten lo mismo |
| C7 | **Catálogo fijo de conceptos** con texto libre: extras `bono`, `horas_extra`, `movilidad`, `otro`; descuentos `adelanto`, `falta`, `tardanza`, `dano`, `retencion`, `otro` | Suficiente para empezar; un catálogo por empresa puede esperar |
| C8 | **Eventos de pago sin persona:** solo id del pago, código, monto, fecha y medio | Los eventos pueden salir por webhooks. Dinero no necesita saber a quién |
| C9 | **Auditoría de pagos sin montos** (ids, código y estado), igual que contratos | Lo pagado es, en la práctica, el sueldo |
| C10 | **El asistente no lee pagos ni sueldos en la primera versión** y toda escritura suya queda como propuesta | Lo leído viaja al modelo de IA. «Si fallamos, que sea por exceso» |
| C11 | **Períodos:** semana de lunes a domingo; quincena del 1 al 15 y del 16 a fin de mes; mes calendario. «Toca pagar» cuando el período ya terminó; el que está en curso se puede pagar antes | Regla simple y predecible |
| C12 | **Pago en partes no existe como tal:** lo que se entrega antes de completar el pago es un adelanto y se descuenta solo al cerrar | Evita un cuarto estado («parcial») y abonos |

### 3.2 Fases

| Fase | Nombre | Qué entrega | Útil sola |
|---|---|---|---|
| **1** | **Pagar y dejar constancia** | Acuerdo de pago, pago con descuentos automáticos de adelantos (también en cuotas), por pagar / pagado con fecha y medio, constancia, historial en la ficha, anular con rastro, Dinero avisado | **Sí** |
| 2 | Menos tecleo, más control | Pagar a varios, pagos sueltos, cambiar cuota o registrar devolución, descuento sugerido por faltas, foto del comprobante, resumen del mes, CSV para el contador, aviso de día de pago | Sobre la 1 |
| 3 | Cada quien lo suyo | El trabajador ve sus pagos y marca «recibí», acceso más fino, estado de cuenta imprimible, conceptos propios, datos de cobro cifrados, destajo | Sobre la 2 |

Las fases 2 y 3 se iban a detallar cuando la 1 llevara dos o tres ciclos de pago reales; el dueño pidió construir la 2 de inmediato (§5). La 3 sigue pendiente.

### 3.3 Fase 1 · Datos (migración `0055_pagos_de_personal`)

Esquema `personal`. Receta de `MODULOS-Y-MERCADO.md` §8: `tenant_id`, `unique (tenant_id, id)` donde otra tabla la referencie, llaves foráneas compuestas, índices que empiezan por `tenant_id`, `core.aplicar_aislamiento`, disparador `core.exigir_modulo_en_escritura('personal')`. Montos en céntimos (`bigint`). Ninguna tabla se abre a la plataforma.

**`acuerdos_de_pago`** · modo `insercion` + `grant update (cerrado_en)`

| Columna | Nota |
|---|---|
| `colaborador_id` | → `colaboradores` |
| `periodo` | `semanal`, `quincenal`, `mensual` |
| `monto_centimos` | > 0, lo que gana por período |
| `medio_habitual` | `efectivo`, `transferencia`, `yape`, `plin`, `otro` |
| `vigente_desde`, `cerrado_en` | Único parcial `(tenant_id, colaborador_id) where cerrado_en is null`. Cambiar = cerrar y crear otro: queda el historial de aumentos |
| `creado_por`, `creado_en` | |

**`pagos`** · modo `insercion` + `grant update` solo de las columnas de estado, pago y anulación

| Columna | Nota |
|---|---|
| `numero`, `anio` | Nulos hasta pagar. `unique (tenant_id, anio, numero)`. Correlativo `personal.pago` |
| `colaborador_id` | → `colaboradores` |
| `periodo_desde`, `periodo_hasta` | `hasta >= desde` |
| `base_centimos` | Lo que le toca por el período (≥ 0) |
| `extras_centimos`, `descuentos_centimos` | Suma de sus líneas |
| `a_pagar_centimos` | `= base + extras − descuentos`, y ≥ 0 (los dos como `check`) |
| `estado` | `pendiente`, `pagado`, `anulado` |
| `pagado_el` (día), `medio_de_pago`, `numero_de_operacion`, `pagado_por`, `pagado_en` | `check`: `pagado` exige día y medio; `(numero is null) = (pagado_en is null)` |
| `nota` | |
| `reemplaza_a` | → `pagos` (el que corrige) |
| `anulado_en`, `anulado_por`, `motivo_anulacion` | `check`: `(estado = 'anulado') = (anulado_en is not null)` |
| `creado_por`, `creado_en` | |

Único parcial `(tenant_id, colaborador_id, periodo_desde, periodo_hasta) where estado <> 'anulado'`. Índices: `(tenant_id, colaborador_id, periodo_hasta desc)`, `(tenant_id, estado, periodo_hasta desc)`, `(tenant_id, pagado_el desc, id desc)`.

**`pago_conceptos`** · modo `insercion`, sin ningún `update`

| Columna | Nota |
|---|---|
| `pago_id`, `orden` | → `pagos`; `unique (tenant_id, pago_id, orden)` |
| `tipo` | `extra`, `descuento` |
| `clase` | Catálogo de C7; `check` de que la clase corresponde al tipo |
| `monto_centimos` | > 0 |
| `descripcion` | Hasta 200 caracteres |
| `adelanto_id` | → `adelantos`; `check (clase = 'adelanto') = (adelanto_id is not null)`. Índice parcial `(tenant_id, adelanto_id)` |

**`adelantos`** (columnas nuevas)

| Columna | Nota |
|---|---|
| `cuota_centimos` | Nulo = se descuenta todo en el siguiente pago. `check`: > 0 y ≤ monto |
| `medio_de_pago` | Por defecto `efectivo` (cierra H2) |
| `saldado_en`, `saldado_por`, `motivo_saldado` | Cerrar a mano lo que falta sin descontarlo: «ya se cobró antes de usar pagos», «se perdona», «lo devolvió». Se suma al `grant update` |

Al cerrar la migración: ejemplos nuevos en `infra/database/aislamiento-ejemplos.ts`, `pnpm db:migrar` dos veces en la base de pruebas del carril. Neon, solo con permiso del dueño y siguiendo `docs/NEON-MIGRACION.md`.

### 3.4 Fase 1 · Reglas del servidor

1. **Propuesta del pago** (función pura): base = monto del acuerdo vigente; descuentos = por cada adelanto vivo con saldo de esa persona, del más antiguo al más nuevo, `min(saldo, cuota o saldo entero)`, **sin dejar el pago en negativo** (lo que no entra queda para el siguiente).
2. Preparar: persona no archivada; período sin otro pago vivo igual; cada línea de adelanto es de esa persona, no está anulada ni saldada, y no supera su saldo (con las filas bloqueadas); a pagar ≥ 0.
3. Pagar: solo desde `pendiente`; fecha de pago no futura; medio obligatorio; toma el número; vuelve a comprobar saldos; emite el evento. Dos personas pagando lo mismo a la vez: gana una, la otra recibe «ya está pagado».
4. Descartar: solo `pendiente`; sin motivo; no gasta número.
5. Anular: solo `pagado`; **crítica**, con motivo y confirmación; los adelantos recuperan su saldo; emite el evento.
6. Anular un adelanto: se rechaza si ya se descontó en un pago pagado («anula primero el pago PP-…»); si solo está en un pago por pagar, ese pago se rehace sin esa línea en la misma operación.
7. Saldar adelantos: con motivo; deja el saldo en cero sin tocar pagos.
8. Con alcance «propios» las herramientas de pagos responden «sin permiso» (como hoy el resumen).

### 3.5 Fase 1 · Herramientas (todas por `ejecutar()`)

Los nombres `pago_*` y `pagos_*` a secas ya son de los pagos a proveedores; por eso llevan `personal`.

| Herramienta | Qué hace | Permiso · criticidad |
|---|---|---|
| `acuerdo_pago_fijar` | Dice cuánto gana, cada cuánto y por qué medio; cierra el anterior | `personal:pagos` · normal |
| `acuerdo_pago_ver` | El vigente y los anteriores de una persona | `personal:pagos` · lectura |
| `pagos_personal_periodo` | La pantalla de pagar: por cada persona activa, su pago por pagar o pagado del período, o la propuesta calculada; faltas y tardanzas del período como dato | `personal:pagos` · lectura |
| `pago_personal_preparar` | Guarda un pago por pagar con sus líneas (idempotente). Con `reemplazaA` descarta o enlaza el anterior | `personal:pagos` · normal |
| `pago_personal_pagar` | Lo marca pagado: fecha, medio, operación (idempotente, `mueveDinero`) | `personal:pagos` · normal |
| `pago_personal_descartar` | Quita uno por pagar | `personal:pagos` · normal |
| `pago_personal_anular` | Anula uno pagado, con motivo | `personal:anular` · **crítica** |
| `pago_personal_ver` | Un pago con sus líneas y el saldo que queda de cada adelanto (para la hoja y la constancia) | `personal:pagos` · lectura |
| `pagos_personal_listar` | Historial por persona, estado y fechas, por páginas | `personal:pagos` · lectura |
| `adelantos_saldar` | Cierra a mano uno o varios adelantos, con motivo | `personal:anular` · **crítica** |

Cambios en lo que ya existe: `adelanto_registrar` acepta `cuotaCentimos` y `medioDePago`; el adelanto devuelve `descontadoCentimos`, `saldoCentimos` y su situación (por descontar, descontando, descontado, saldado, anulado); `adelanto_anular` aplica la regla 6.

Manifiesto: permiso nuevo `personal:pagos`, solo en el nivel completo; sección «Pagos»; descripción del módulo al día. Política del asistente (`core/agente/politica.ts`): escrituras en «siempre persona», lecturas en «excluidas» (C10); revisar que el módulo MCP herede lo mismo.

**Eventos** (`packages/shared/src/contratos/personal-pagos.ts`): `pago_personal.pagado { pagoId, codigo, montoCentimos, fecha, medioDePago }` y `pago_personal.anulado { pagoId, codigo }`.

**En Dinero** (`registro`, archivo nuevo de consumidores; solo proponen):

| Evento | Propuesta en la bandeja |
|---|---|
| `pago_personal.pagado` con monto > 0 | Egreso en «Sueldos», «Pago de personal PP-…», con el medio del pago, referencia `pago_personal:<id>`. Con monto 0 (todo se fue en adelantos) no propone nada |
| `pago_personal.anulado` | Retira el borrador si seguía pendiente; si el egreso ya existe, propone anularlo con prioridad alta |
| `adelanto.anulado` (cierra H1) | Lo mismo, con la referencia `adelanto:<id>` |
| `adelanto.registrado` (ya existe) | Ahora lleva el medio de pago del adelanto |

Con esto «Sueldos» en Dinero suma adelantos más pagos: exactamente el dinero que salió.

### 3.6 Fase 1 · Pantallas (móvil primero; 390 y 1280 px, claro y oscuro)

En pantalla nunca se dice «bruto», «neto» ni «líneas»: se dice **«Le toca»**, **«Descuentos»**, **«A pagar»**.

0. **Barra de Personal:** se arma con las secciones del manifiesto, como en Compras o Insumos; así aparecen Pagos, Vacaciones y Contratos (cierra H6).
1. **Pagos** (`/m/personal/pagos`, entre Asistencia y Adelantos).
   - Arriba: «Por pagar: 4 personas · S/ 1,480.00».
   - Una tarjeta por persona: nombre, período («8 al 14 dic»), **A pagar** en grande, y debajo la cuenta corta («S/ 350.00 − adelantos S/ 50.00»). Insignia **Por pagar** o **Pagado 13/12**.
   - Tocar la tarjeta abre la hoja inferior con la cuenta completa: Le toca (editable) · Agregar extra · adelantos ya marcados, cada uno con su monto editable y «queda S/ …» · Agregar descuento · asistencia del período como dato («1 falta») · **A pagar** · fecha de pago (hoy), medio (el habitual) y, si no es efectivo, número de operación.
   - Botón principal **«Marcar pagado»**; secundario «Guardar para después».
   - **Caso normal: dos toques por persona** (tarjeta y «Marcar pagado»).
   - Persona sin acuerdo: la tarjeta dice «Falta decir cuánto gana» y la misma hoja lo pregunta (monto, cada cuánto, medio).
   - Al pagar: aviso con «Ver constancia» y «En tu bandeja quedó el egreso por aprobar».
   - Segunda pestaña **Historial**: filtros por persona, mes y estado; al abrir uno: ver constancia, anular (con motivo) y «Corregir» (anula y abre el nuevo ya lleno).
2. **Constancia de pago** (`/m/personal/pagos/:id/constancia`), con las piezas de `shared/impresion` (hoja A5, bloque de datos, tabla, línea de firma, botón de imagen): empresa, código y fecha de pago, trabajador y documento, período, la cuenta completa, medio y operación, «le queda por descontar S/ …», **Recibí conforme** (firma, nombre, documento) y **Entregado por**. Pie fijo: «Documento interno. No es boleta de pago.» Una anulada se ve marcada como anulada.
3. **Ficha del colaborador**: tarjeta «Cómo se le paga» («S/ 350.00 cada semana · efectivo», con Cambiar) y sección «Pagos» (últimos y enlace al historial). En Adelantos, cada uno con su situación y lo que falta; arriba, «Debe S/ 300.00 de adelantos». Sin `personal:pagos`, estas partes no se piden ni se muestran.
4. **Nuevo adelanto**: se agregan «Medio» y el interruptor «Descontar en cuotas» con «S/ por pago» y la ayuda «≈ 4 pagos». En la lista de adelantos, columna «Por descontar».
5. **Primer uso**: paso único «Adelantos anteriores», con todos marcados para darlos por descontados; se desmarcan los que todavía se deben (según D4).

Cada pantalla con sus estados de carga, vacío y error, y sin botones de escritura para quien no puede escribir.

### 3.7 Fase 1 · Permisos y privacidad

- Ver y hacer pagos, y ver o cambiar cuánto gana alguien: `personal:pagos`. Anular y saldar: `personal:anular` con confirmación.
- Según D1, además solo dueño y administradores (comprobación por rol en una sola función del módulo).
- Nivel lectura: no ve pagos ni acuerdos. Sigue viendo adelantos como hoy; cerrar eso es un cambio aparte que conviene proponer junto con D1.
- Quien aprueba borradores en Dinero ve el monto y el código del pago, no el nombre. Es inevitable: es dinero que sale de caja.
- Las tablas nuevas no se abren a la plataforma (Datayros no las ve).
- Pendiente, antes de ofrecerlo a terceros: revisión de la ley de datos personales (29733), ya anotada en `PLAN-PAGOS-EN-DINERO.md` §9.

### 3.8 Fase 1 · Pruebas (sin e2e)

- **Unitarias del dominio:** períodos (semana, quincena, mes, fin de mes y año bisiesto); propuesta de descuentos (cuota, saldo menor que la cuota, varios adelantos, tope en cero, arrastre); totales; transiciones de estado; código `PP-`; situación del adelanto.
- **Integración contra PostgreSQL real, con dos empresas:** una no ve, paga, anula ni descuenta nada de la otra, ni cambiando el identificador; lectura y alcance «propios» reciben «sin permiso»; pagar baja el saldo del adelanto y anular lo devuelve; dos pagos no descuentan el mismo saldo; pagar dos veces a la vez deja un solo pago y un solo número; repetir la llamada idempotente no duplica; la base rechaza cambiar montos o borrar; la auditoría no tiene montos y los eventos no tienen persona.
- **Consumidores de Dinero:** borrador de egreso al pagar; nada con monto cero; retiro del borrador o propuesta de anulación al anular pago o adelanto; no se duplica si el evento llega dos veces.
- **Web:** lógica de la hoja (sumas, validaciones, textos), constancia (pagada y anulada), tarjetas por estado.
- **Catálogo:** cada herramienta nueva en una sola lista de la política del asistente, con su ayuda completa; ejemplos de aislamiento de las tablas nuevas.
- La suite completa y la de integración se corren **en la PC Asus** con base propia (`CAPAZ_TEST_DB`). La revisión visual la hace una persona.

### 3.9 Fase 1 · Orden de trabajo y «hecho cuando»

| Paso | Qué | Hecho cuando |
|---|---|---|
| 1 · Datos | Migración `0055`, esquema, contratos y eventos en `shared`, ejemplos de aislamiento | Migra en limpio y dos veces; pruebas de catálogo en verde |
| 2 · Personal | Dominio, repositorios, las 10 herramientas, cambios en adelantos, manifiesto y política | Un pago descuenta un adelanto en cuotas, se paga, se anula y el saldo vuelve; aislamiento entre dos empresas |
| 3 · Dinero | Consumidores nuevos y el de `adelanto.anulado` | Pagar deja su egreso propuesto; anular lo retira o propone anularlo |
| 4 · Pantallas | Las de §3.6 | Revisión visual a 390 y 1280 px, claro y oscuro |

**Fase 1 hecha cuando:** Atlantisgraf paga dos períodos seguidos desde la pantalla, cada trabajador firma su constancia y «Sueldos» en Dinero coincide con lo entregado.

Antes de construir: contar cuántos adelantos vigentes hay en producción (para el paso «Adelantos anteriores») y registrar este plan como carril en `PLAN-PARALELO.md`.

---

## 4. Decisiones del dueño

| # | Pregunta | Recomendación |
|---|---|---|
| D1 | **¿Quién puede ver cuánto gana cada uno y hacer los pagos?** | **Solo tú y los administradores**, para empezar. Si alguien más paga, se abre a quien tenga acceso completo a Personal, sabiendo que hoy esa persona ya ve los sueldos de los contratos |
| D2 | **Al marcar un pago como pagado, ¿la caja baja sola o pasa por tu bandeja para que la apruebes?** | **Por la bandeja**, igual que hoy los adelantos: es un toque más y respeta la regla de que el dinero lo confirma una persona. Si después de unas semanas estorba, se hace el pago de varios con un solo paso (fase 2). Que baje sola es cambiar una regla de todo el sistema |
| D3 | **¿Cómo se llama?** Sección: «Pagos», «Sueldos» o «Pagos al personal». Estado: «Pagado» o «Cancelado». Hoja: «Constancia de pago» o «Recibo de pago» | **«Pagos»**, **«Pagado»** con **«Fecha de pago»**, y **«Constancia de pago»**. «Cancelado» se evita porque en Pedidos significa anulado |
| D4 | **Los adelantos que ya están registrados hoy, ¿ya se los descontaste?** | **Darlos todos por descontados** el día que se empiece, y desmarcar a mano los que todavía se deban |
| D5 | **¿Confirmas que esto es la cuenta interna y no la planilla legal?** (AFP, ONP, EsSalud, CTS, gratificaciones y boleta los sigue viendo tu contador) | **Sí.** Y preguntarle al contador dos cosas: si los descuentos por adelantos necesitan autorización firmada o tienen tope, y si la constancia firmada le sirve como respaldo del pago |

---

## 5. Lo construido y en qué se apartó de este plan

Decisiones del dueño: D1 a D5 tal como se recomendaron. Sobre D4, la regla quedó más estricta que la recomendación: **nada se descuenta de un adelanto anterior hasta que una persona confirme el paso «Adelantos anteriores»**, y lo garantiza el servidor.

### 5.1 Fase 1 (migración `0055_pagos_de_personal`)

Lo del §3.3 a §3.8, con estas diferencias:

- **Candado de D4:** columna `personal.adelantos.anterior_sin_confirmar` (los que ya existían nacen en `true`; los nuevos, en `false`). El servidor no propone ni acepta descontar uno así, ni al preparar ni al pagar. Dos herramientas más de las previstas: `adelantos_anteriores_ver` y `adelantos_anteriores_confirmar` (crítica). En la pantalla se **marcan los que todavía se deben**; el resto se da por descontado (el plan decía lo inverso; el resultado es el mismo).
- **12 herramientas, no 10**, y una sola función (`sinAccesoAPagos`) que aplica D1 además del permiso `personal:pagos`.
- Un disparador (`personal.cuidar_estado_del_pago`, con permisos de quien llama) impide que un pago retroceda de estado o cambie sus datos de pago.
- Editar un pago por pagar es descartarlo y crear otro enlazado (`reemplaza_a`): los pagos son de solo inserción.
- En la hoja del adelanto se agregó «Ya no descontar» (`adelantos_saldar`).
- Tras guardar «cómo se le paga», la hoja se cierra y se vuelve a tocar la tarjeta para pagar (no encadena).

### 5.2 Fase 2 (migración `0056_pagos_de_personal_fase_2`)

| Pieza | Cómo quedó |
|---|---|
| Pagar a varios | `pagos_personal_pagar_varios` (crítica): a cada persona, lo propuesto o su pago ya preparado, por su medio habitual; todo o nada. **No se puede usar mientras queden adelantos anteriores sin confirmar** |
| Pagos sueltos | `pago_personal_preparar` con `tipo: 'suelto'`: un solo día, motivo obligatorio, no choca con los pagos de período ni cuenta como el período de la persona |
| Cuota y pausa | `adelanto_ajustar`: cambia la cuota o pausa el adelanto (no se propone, pero se puede descontar a mano) |
| Devolución en dinero | `adelanto_devolucion_registrar` / `_anular` (crítica) / `adelanto_devoluciones_listar`, tabla `personal.adelanto_devoluciones`. Baja el saldo; Dinero propone el ingreso en «Otros ingresos» y lo deshace si se anula. Tampoco se acepta sobre un adelanto anterior sin confirmar |
| Descuento por faltas | El acuerdo guarda, si el dueño quiere, cuánto descuenta por falta (`por_falta_centimos`). La pantalla lo **sugiere** con un botón; nunca se aplica solo. No hay fórmula legal: es el monto que el dueño escribe |
| Comprobante | `pago_personal_comprobante_guardar` / `_ver`, tabla `personal.pago_comprobantes` (foto o PDF como `data:`, hasta 150 000 caracteres, solo inserción) |
| Resumen y CSV | `pagos_personal_resumen` por fecha de pago: lo entregado, adelantos dados, devoluciones, por persona y por medio. La hoja de cálculo la arma la pantalla |
| Aviso de día de pago | `personal_pendientes`: una tarjeta en «Mi día» (sin nombres) cuando hay pagos atrasados o el período termina hoy o mañana. Solo la ve quien administra los pagos |

**Lo que no se hizo de la fase 2:** «un solo paso en la bandeja de Dinero». Pagar a varios deja un egreso por aprobar por cada pago, porque la bandeja solo sabe aprobar de uno en uno; aprobar varios juntos es un cambio del núcleo, no de Personal.

### 5.3 Fase 3 (sin empezar)

El trabajador ve sus pagos y marca «recibí»; acceso más fino que «dueño y administradores»; estado de cuenta imprimible por persona; conceptos propios de cada empresa; datos de cobro (cuenta, número de Yape) cifrados; pago a destajo. Además, lo que quedó corto en la 2: aprobar varios egresos de un paso, descontar adelantos desde la hoja simple de pago suelto, y elegir fecha o medio al pagar a varios.


### 5.4 Correcciones tras la revisión independiente (antes de publicar)

- **La bandeja de borradores no enseña sueldos.** Una propuesta lleva los argumentos de su herramienta (cuánto gana alguien, cuánto se le paga). Ahora quien no puede usar la herramienta propuesta no ve el borrador en la lista, el detalle, el resumen, las métricas ni «Mi día», y tampoco lo corrige, aprueba o descarta. Las herramientas de pagos llevan la marca `soloAdministracion`: solo dueño y administradores. La regla vive en `core/borradores` y vale para todos los módulos.
- **Período incompleto.** Si se cambia cada cuánto se le paga a alguien (o un pago cortó el período), lo que toca no es un período entero: la fila sale marcada (`periodoRecortado`), no propone monto, no suma a «por pagar» y «pagar a varios» la rechaza (también en el servidor) hasta que alguien escriba cuánto le toca. No se prorratea.
- **Un pago anulado que no era el último vuelve a tocar.** Lo pagado se mira sin huecos (hasta 400 días atrás), no por el último día pagado. Si ese período no debe volver a pagarse, se cierra con un pago en S/ 0.
- **No se anula la devolución de un adelanto ya cerrado**: la deuda no volvería.
- **No se archiva a quien tiene un pago por pagar**: antes hay que pagarlo o descartarlo.
- La auditoría de las devoluciones de adelanto ya no guarda el monto.
