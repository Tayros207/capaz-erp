# Opciones: boletas y facturas electrónicas, y adjuntar diseños a los pedidos

**Fecha de consulta:** 2026-12-01 · **Estado:** investigación para decidir. No se construyó, contrató ni creó ninguna cuenta. No cambia la decisión del 14-nov de dejar SUNAT para la etapa final.

**Cómo leer las marcas:**

- ✅ leído en la fuente oficial o en la página del propio proveedor.
- ⚠️ visto solo en un resumen de buscador o en guías de terceros. **Confirmar antes de decidir.**

Los precios son los publicados ese día y pueden cambiar. Lo legal debe confirmarlo tu contador.

---

# Parte A · Boletas y facturas electrónicas (SUNAT)

## A.1 Lo que hay que saber

| Dato | Detalle | Marca |
|---|---|---|
| Quién está obligado | Desde el **1 de junio de 2026**, las empresas en régimen MYPE Tributario, Especial o General son emisoras electrónicas. Las nuevas, desde el día en que sacan su RUC ([RS 000075-2026](https://www.sunat.gob.pe/legislacion/superin/2026/000075-2026.pdf)) | ✅ |
| Nuevo RUS | Quien sale del Nuevo RUS queda obligado desde el mes siguiente (misma resolución) | ✅ |
| Registros de ventas y compras | Quien deba llevarlos, los lleva en el SIRE (el sistema de SUNAT para esos registros) (misma resolución) | ✅ |
| Plazo para enviar una factura | Hasta 3 días calendario después del día de emisión ([El Peruano, norma de 2023](https://busquedas.elperuano.pe/dispositivo/NL/2140551-1)). No comprobé si cambió después | ✅ con esa reserva |
| Plazo del resumen diario de boletas | Hasta 7 días calendario ([SUNAT](https://orientacion.sunat.gob.pe/04-resumen-diario-boleta-de-venta-electronica)) | ⚠️ |

**Hoy en Capaz:** las guías de remisión y los documentos del pedido son de control interno. **No son comprobantes de SUNAT.**

**Palabras que vas a oír:**

- **PSE:** empresa autorizada que arma, firma y envía tus comprobantes por ti.
- **OSE:** empresa autorizada que los valida en lugar de SUNAT.
- **API:** la forma en que Capaz le pediría a ese proveedor «emite esta factura» sin que nadie la escriba dos veces.

## A.2 Los tres caminos

### Camino 1 · Emitir a mano en el portal de SUNAT (SEE-SOL)

Se entra con la Clave SOL y se escribe cada comprobante.

- **Costo:** gratuito según guías de terceros ([ejemplo](https://innvoice.pe/blog/como-emitir-factura-electronica-sunat-2026)) ⚠️
- **Trámites:** tener Clave SOL.
- **Qué construiríamos:** poco. Un campo en el pedido o la venta para anotar el número del comprobante, y que salga en «Para tu contador».
- **A favor:** sirve ya, sin pagar ni depender de nadie.
- **En contra:** se escribe todo dos veces y es fácil equivocarse. No sirve como argumento para vender el ERP.

(Existe además el «Facturador SUNAT», un programa gratuito que se instala en una computadora ⚠️. No encaja bien con un sistema en internet como Capaz.)

### Camino 2 · Un proveedor con API, conectado a Capaz

Capaz arma el borrador, una persona lo aprueba y el proveedor lo envía a SUNAT. Coincide con lo ya propuesto en [PROPUESTA-VENTA-A-TERCEROS.md](PROPUESTA-VENTA-A-TERCEROS.md): no fabricar nosotros el archivo oficial.

| Proveedor | Precio mensual publicado | Comprobantes | Certificado digital | ¿PSE / OSE? | Marca |
|---|---|---|---|---|---|
| [NubeFacT](https://www.nubefact.com/precios) | desde **S/ 70, con IGV** (la página muestra «antes S/ 118»; puede ser promoción). Anual S/ 700 | hasta 500; el adicional se cotiza | incluido | su página dice estar autorizado como ambos | ✅ |
| [Facturalo](https://www.facturalo.pe/precios) (plan solo API) | desde **S/ 15 + IGV**; o S/ 0.10 + IGV por comprobante sin mensualidad | 300 en el plan de S/ 15 | dice que no lo necesitas | dice firmar con un PSE autorizado; **no afirma serlo** | ✅ |
| [APIsPERU](https://apisperu.com/servicios/facturacion) | **S/ 25 + IGV por empresa**; hay plan gratis de 200 al mes | ilimitados en el de pago | no lo indica | no lo indica | ✅ |

- **Trámites de cada empresa:** contratar su plan, dar de alta al proveedor en SUNAT con su Clave SOL, definir sus series y tener correcto su RUC, razón social y dirección fiscal. El detalle exacto del alta hay que pedirlo al proveedor ⚠️
- **Pruebas sin costo:** Facturalo publica un token de prueba; NubeFacT da acceso de prueba al crear una cuenta. No creé ninguna.
- **Para vender Capaz a otros:** NubeFacT publica un programa de [revendedor](https://www.nubefact.com/revendedor) (precio a cotizar). Facturalo permite manejar varios RUC desde una cuenta.

**Qué tendríamos que construir (tamaño: mediano a grande):**

1. Datos que faltan para SUNAT: series de factura y boleta por sucursal, códigos oficiales de unidad de medida y ubicación de la empresa. (RUC, razón social, documento del cliente e IGV por pedido ya existen).
2. Pantalla «borrador de comprobante → revisar → emitir».
3. Estado de cada comprobante (enviado, aceptado, rechazado), reintentos y descarga del PDF y de la respuesta de SUNAT.
4. Anulaciones y notas de crédito. Es lo que más se suele subestimar.
5. Guardar la clave de cada empresa con el proveedor, cifrada y separada por empresa.
6. Revisar el redondeo del IGV por línea (riesgo ya anotado en el plan de construcción): un céntimo de diferencia puede hacer rechazar un comprobante.
7. Reintentos automáticos: **hoy las tareas periódicas no corren en Vercel**, hay que resolverlo antes.

### Camino 3 · Que Capaz emita directo, o que nosotros seamos PSE

- Emitir directo obliga a generar el archivo oficial, firmarlo con certificado y mantener los cambios de SUNAT.
- Para registrarse como PSE, SUNAT pide, entre otras cosas, capital o activos netos de **150 UIT** (unos S/ 825,000), **5 trabajadores o más** y certificación **ISO/IEC 27001** ([SUNAT](https://cpe.sunat.gob.pe/aliados/pse)) ⚠️

**No lo recomiendo.**

## A.3 Recomendación

**Camino 2, cotizando primero con NubeFacT**, porque es el único de los tres que revisé cuya página dice estar autorizado como PSE y OSE, incluye el certificado y tiene programa de revendedor. Al inicio, **cada empresa contrata su propia cuenta** (no revendemos), y en Capaz el proveedor queda como una pieza que se puede cambiar. Mientras no esté construido, seguir emitiendo como hoy o por el portal de SUNAT.

**Antes de aprobar, preguntar:**

- A tu contador: en qué régimen está la empresa, si ya emite electrónicamente y con qué, y si necesita **guía de remisión electrónica** (no la investigué a fondo; SUNAT remite al Anexo X de la RS 123-2022 ⚠️).
- Cuántas boletas y facturas se emiten al mes (decide el plan).
- A NubeFacT: precio vigente sin promoción, costo por encima de 500, condiciones de revendedor y ambiente de pruebas.

---

# Parte B · Adjuntar diseños a los pedidos

## B.1 El punto de partida

- Los diseños pesan mucho (PDF, AI, PSD). Capaz hoy solo acepta envíos pequeños, y Vercel corta en **4.5 MB** lo que pasa por el servidor ([límites](https://vercel.com/docs/functions/limitations)) ✅. Por eso el archivo debe ir **directo del navegador al almacén**, con un permiso temporal que da Capaz. Las tres opciones lo permiten.
- Los diseños son de tus clientes: el almacén debe ser **privado** y cada empresa ver solo lo suyo.

## B.2 Opciones

| | Cloudflare R2 | Vercel Blob | Neon Object Storage |
|---|---|---|---|
| Guardar 1 GB al mes | US$ 0.015 | US$ 0.041 (São Paulo, plan Pro) | US$ 0.023 |
| Incluido gratis | 10 GB al mes | se descuenta del crédito del plan Pro (monto no revisado) | 5 GB en plan gratuito |
| Descargar | **sin costo** | US$ 0.073 por GB | cuenta dentro de la transferencia del proyecto |
| Tamaño por archivo | 5 GiB de una vez | hasta 5 TB (por partes desde 100 MB, recomendado) | 5 GiB de una vez |
| Archivos privados | enlaces temporales (máximo 7 días) | sí, pero **cada descarga pasa por nuestro servidor** | enlaces temporales (máximo 7 días) |
| Cuenta nueva | sí (Cloudflare) | no, ya usamos Vercel | no, ya usamos Neon |
| ¿Disponible para nosotros? | sí | sí | **no**: no está en São Paulo, donde está nuestra base |
| Fuentes ✅ | [precios](https://developers.cloudflare.com/r2/pricing/), [enlaces](https://developers.cloudflare.com/r2/api/s3/presigned-urls/), [límites](https://developers.cloudflare.com/r2/platform/limits/) | [precios](https://vercel.com/docs/vercel-blob/usage-and-pricing), [São Paulo](https://vercel.com/docs/pricing/regional-pricing/gru1), [subida](https://vercel.com/docs/vercel-blob/client-upload) | [resumen y regiones](https://neon.com/docs/storage/overview), [precios](https://neon.com/pricing) |

Sin confirmar en R2: si pide tarjeta o plan de pago para activarlo, y en qué país se pueden guardar los archivos ⚠️

**Ejemplo para dimensionar** (supuesto, no tu dato real): 100 pedidos al mes con un diseño de 50 MB son 5 GB nuevos al mes, unos 60 GB al cabo de un año. Guardarlos costaría cerca de **US$ 0.75 al mes en R2** y **US$ 2.50 en Vercel Blob** más las descargas.

**Otra salida, casi sin trabajo:** un campo «enlace al diseño» en el pedido, donde se pega el enlace de Google Drive. Cuesta poco construirlo, pero Capaz no controla quién puede abrirlo ni se entera si alguien borra el archivo.

## B.3 Qué tendríamos que construir (tamaño: mediano)

1. Una tabla de adjuntos (pedido, nombre, tamaño, tipo, quién lo subió), separada por empresa.
2. El permiso temporal para subir y para descargar, que se entrega solo a quien puede ver ese pedido.
3. Botón de subir con barra de avance en la ficha del pedido, y lista de adjuntos.
4. Reglas: tipos permitidos, tamaño máximo (propongo empezar con 200 MB por archivo) y qué pasa al cancelar o borrar.
5. Un tope de espacio por empresa, si se vende a terceros.
6. El enlace público de seguimiento del pedido **no** debe mostrar adjuntos, salvo que lo decidas aparte.

## B.4 Recomendación

**Cloudflare R2** con almacén privado. Es el más barato, no cobra las descargas y los archivos grandes no pasan por nuestro servidor (importa, porque ya hubo un bloqueo en Vercel por consumo). Coincide con lo propuesto antes en [PROPUESTA-DE-MEJORAS.md](PROPUESTA-DE-MEJORAS.md) (punto T4). Requiere que **tú** crees la cuenta de Cloudflare y apruebes el gasto.

**Preguntas para ti:** ¿cuánto pesa un diseño típico?, ¿cuánto tiempo hay que conservarlos? y ¿el cliente final debe poder subir o ver el arte?
