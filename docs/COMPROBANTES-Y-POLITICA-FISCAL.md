# Comprobantes y política fiscal por empresa

Decisión del 2026-12-11. Módulo `registro` (Finanzas). Reemplaza el arreglo provisional de la tabla de compras dentro de «Declaración del mes».

## Cada cosa en su lugar

| Qué | Dónde | Quién lo escribe |
|---|---|---|
| Cómo declara la empresa: régimen, tasa de IGV, pago a cuenta de renta, meses para declarar una compra, reglas de serie | **Ajustes de Finanzas › Comprobantes** (`registro.politica_fiscal`, una fila por empresa) | Quien configura Finanzas (`registro:configurar`). Rara vez. |
| Las facturas y boletas, de compra y de venta | **Comprobantes** (`/comprobantes`), pestañas Compras y Ventas (`registro.comprobantes`) | Quien anota (`registro:editar`), a diario. |
| IGV por pagar, renta, neto, diferencia, alertas, Excel | **Para tu contador › Declaración del mes** (`/contador`) | Nadie: solo lee y calcula. Lo único que se escribe es el saldo a favor del mes anterior. |

Regla: lo que se puede deducir, no se escribe. Se escribe fecha, serie y número, total con IGV, la otra parte y una descripción. Salen solos: el tipo (de la serie), la base y el IGV (del total y la tasa de la empresa), y todos los totales de la declaración.

## Por qué la política va en el servidor

Antes el régimen se recordaba en el navegador (`localStorage`): cada persona y cada equipo veían uno distinto, y otra empresa en el mismo navegador heredaba el de la anterior. Ahora es un dato de la empresa, con la misma seguridad que el resto (`tenant_id`, aislamiento por fila, módulo en solo lectura).

La política se guarda **entera** (`politica_fiscal_guardar`) y se lee con `politica_fiscal_ver`. Sin fila rigen los valores de partida de `@capaz/shared` (`POLITICA_FISCAL_POR_DEFECTO`: RMT, IGV 18 %, 12 meses, sin reglas propias). El asistente no la puede cambiar (`PROHIBIDAS`): es configuración fiscal.

Lo que dice la política:

- **Régimen** y **pago a cuenta de renta** (vacío = el del régimen).
- **Tasa de IGV** (18 % de partida).
- **Meses para declarar una compra**: de 1 a 12 (SUNAT da hasta 12 para el crédito fiscal). Lo hace cumplir el servidor al anotar.
- **Reglas de serie**: «las series que empiezan con X son del tipo Y». Las de la empresa mandan sobre las de siempre (`REGLAS_DE_SERIE_BASE`: `EB`/`B` boleta, `NV` nota de venta sin crédito, `F`/`E` factura); gana el prefijo más largo. Así una empresa puede tratar una serie como «Otro» (sin crédito fiscal) sin tocar el código, y otra empresa tiene las suyas.

Lo que **no** es política: el tipo de cada comprobante ya anotado (se anotó con la regla de ese día) y los importes (se copian del papel).

## Fecha de emisión y periodo de declaración

Son dos cosas distintas. Una compra emitida en octubre puede llegar en noviembre y declararse en noviembre. `registro.comprobantes.periodo` (`AAAA-MM`, nulo = el mes de la emisión) dice dónde se declara. Reglas, también en el servidor: nunca antes del mes de emisión y no más allá del plazo de la política.

La pantalla de Comprobantes trabaja sobre un «mes que declaras». Una fila con fecha de un mes anterior se anota con ese periodo sin que la persona lo marque; una de un mes posterior se rechaza. Los registros de ventas y de compras, y la declaración, se arman por periodo, no por fecha de emisión.

## Varias filas, un solo comprobante

En la hoja de cálculo cada producto de una factura va en su propia fila. SUNAT ve un comprobante con un solo total. La tabla junta las filas con la misma serie y número (en compras, del mismo proveedor), suma los totales y une las descripciones. Si una de las filas tiene error, el comprobante espera entero: no se anota con un total que no es el del papel. Si las filas tienen fechas distintas, se avisa.

## Facturas que vienen de Compras

Una factura de proveedor puede existir en dos lugares: como factura del módulo **Compras** (control de la orden de compra y su conciliación) y como comprobante en **Comprobantes** (el registro tributario). Son dos registros de la misma factura; no se duplican porque el registro del mes los cruza antes de sumar.

- **Una sola fuente para lista y resumen.** La lista «En el registro del mes» y la línea de totales salen del mismo cálculo (`registroDeComprasDe`), el que usa también la declaración: lo que sumas es lo que ves.
- **Cómo se reconoce que es la misma factura.** Primero por origen (`origenTipo = factura_de_proveedor`, `origenId`); si no, por proveedor (su id, o el RUC si es válido), serie y número sin ceros a la izquierda ni distinción de mayúsculas. El tipo no cuenta: una factura anotada como boleta por error no debe contarse dos veces. Las notas de crédito y débito nunca cancelan una factura. Una factura anulada por baja en Comprobantes sigue reservando su número; una anulada por error no.
- **En la lista** las que vienen de Compras llevan «Viene de Compras», son de solo lectura (no tienen «Anular»: se anulan en Compras) y enlazan a su orden o a la lista de facturas, solo si la persona tiene acceso a ese módulo. Si están en otra moneda sin tipo de cambio dicen «No suma: falta el tipo de cambio» y el resumen las cuenta aparte.
- **Según el acceso.** Si la empresa no tiene Compras no se dice nada. Si lo tiene y la persona no entra, la pestaña avisa que lo que ve no incluye esas facturas (dos personas pueden ver un IGV distinto por esta razón: avísalo a quien administra). Si la lectura falló, avisa que el total puede quedarse corto. Con acceso «solo lo mío» no se avisa de recorte: las facturas de Compras se entregan por empresa.
- **Declararla en otro mes, o con su tipo de cambio.** Una factura de Compras se declara en el mes de su fecha, y en otra moneda no suma (Compras no guarda tipo de cambio). En su fila de la lista hay un botón: «Declarar en otro mes» (soles) o «Anotar con tipo de cambio» (dólares o euros). Abre la hoja con los datos de la factura y la anota como comprobante con origen `factura_de_proveedor` y el código de esa factura: desde entonces gana el comprobante y la de Compras deja de contar, en el mes que sea. La hoja pide el mes en que se declara (nunca antes de la emisión ni más allá del plazo de la política) y avisa que cambiar una factura de mes no corrige lo que ya se presentó: sin cierre de periodo, esa decisión es de la persona y su contador.
- **Una factura de Compras, un comprobante.** El servidor no deja anotar dos comprobantes vigentes de la misma factura (índice único `uq_registro_comprobantes_factura_de_proveedor`, migración 0047) y dice cuál es el que ya la tiene. Si ese comprobante se anula por error, la factura se puede volver a anotar. Solo una compra puede venir de una factura de proveedor.
- **Antes de anotar.** Si lo escrito en la tabla rápida coincide en serie y número con una factura de Compras, la tarjeta avisa: con el mismo proveedor, que cuenta una sola vez con lo que se anote (y lo repite al guardar); con otro, de quién es la de Compras para que se elija el mismo y no cuente dos veces.
- **Posible repetida.** Dos compras con la misma serie y número (sin ceros) que no son del mismo proveedor y tienen el mismo total (±S/ 0.10), o el mismo RUC en dos contactos, salen con la insignia «¿Repetida?» en la lista y como alerta bloqueante en la declaración. Cuentan las dos: no se adivina cuál es la buena. Se corrige anulando el comprobante repetido o eligiendo el proveedor correcto.

## Ventas

Las facturas de venta suelen ser una sola serie consecutiva: la fila nueva propone el número que sigue (el del último comprobante del tipo, anulados incluidos, porque conservan su correlativo). Los pedidos sin comprobante se completan desde el pedido. La boleta no pide cliente; la factura sí.

## Qué no cubre todavía

- Importar el histórico desde Excel. Los datos anteriores a cierto año no traen serie y número, solo un correlativo, y no sirven para importar tal cual.
- Notas de crédito y de débito en la tabla rápida: piden el comprobante que corrigen y van por la hoja «con más detalle».
- Un cierre de periodo (impedir anotar en un mes ya declarado, y avisar si lo que se mueve de mes ya se presentó).
- Adjuntar la foto o el PDF del comprobante, y enlazar el egreso con su comprobante.
- Una empresa con dos RUC se carga como dos empresas: cada una con su política.

## Cómo dejar lista una empresa

1. Ajustes de Finanzas › Comprobantes: régimen, pago a cuenta de renta si el contador dio uno distinto, y las reglas de serie que su contador pida (por ejemplo, una serie de comisiones del banco como «Otro»).
2. Comprobantes: elegir el mes y anotar. La declaración se actualiza sola.
