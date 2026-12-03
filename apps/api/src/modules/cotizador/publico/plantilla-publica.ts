import { formatearSoles } from '@capaz/shared';
import { documento, escapar } from '../../../core/publico/pagina.js';
import type { DetallePublico } from '../domain/enlaces.js';

export { escapar, paginaDeError, paginaDeEspera } from '../../../core/publico/pagina.js';

// Páginas HTML del enlace público: español, sin JavaScript y con TODO texto externo escapado. Los únicos datos que
// entran son los del `DetallePublico` (lista blanca); aquí no se lee nada de la base.

export const AVISOS = {
  aprobada: 'Gracias: registramos tu aprobación. La empresa se pondrá en contacto contigo.',
  rechazada: 'Registramos tu respuesta. Gracias por avisarnos.',
  sin_cambio: 'Esta cotización ya tenía una respuesta: no se cambió nada.',
  elige: 'Elige al menos una opción para aprobar.',
} as const;
export type CodigoDeAviso = keyof typeof AVISOS;
export const esAviso = (v: unknown): v is CodigoDeAviso => typeof v === 'string' && Object.hasOwn(AVISOS, v);

/** La misma página para un enlace inexistente, vencido, revocado o de una versión que ya no rige: no se distingue. */
export const paginaNoDisponible = (): string =>
  documento({ titulo: 'Cotización no disponible', cuerpo: '<section class="hoja"><h2>Esta cotización ya no está disponible</h2><p class="nota">Pídele a quien te la envió un enlace nuevo.</p></section>' });

const dia = (v: string | null): string => {
  const m = v ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

const ETIQUETA_DE_ESTADO: Readonly<Record<string, { texto: string; clase: string }>> = {
  emitida: { texto: 'Pendiente de tu respuesta', clase: '' },
  enviada: { texto: 'Pendiente de tu respuesta', clase: '' },
  aceptada: { texto: 'Aprobada', clase: 'aprobada' },
  rechazada: { texto: 'Rechazada', clase: 'mala' },
  anulada: { texto: 'Anulada', clase: 'mala' },
};

function encabezado(e: DetallePublico['empresa']): string {
  const logo = e.logo ? `<img src="${escapar(e.logo)}" alt="">` : '';
  const datos = [e.ruc ? `RUC ${e.ruc}` : '', e.direccion ?? '', e.telefono ?? '', e.correo ?? ''].filter(Boolean).map((x) => `<p>${escapar(x)}</p>`).join('');
  return `<section class="hoja empresa">${logo}<div><h1>${escapar(e.razonSocial)}</h1>${datos}</div></section>`;
}

function filasDeLineas(d: DetallePublico, conOpciones: boolean): string {
  return d.lineas
    .map((l) => {
      const marca = d.estado === 'aceptada' && l.aceptada ? ' <span class="estado aprobada">Aprobada</span>' : '';
      const celda = conOpciones ? `<label class="opcion"><input type="checkbox" name="posicion" value="${l.posicion}"><span>${escapar(l.descripcion)}</span></label>` : `${escapar(l.descripcion)}${marca}`;
      // Con opciones no hay total general y cada una se ve con su IGV; con total, sin IGV para que las líneas sumen el subtotal.
      return `<tr><td>${celda}</td><td class="der">${escapar(l.cantidad)}</td><td class="der">${formatearSoles(d.conOpciones ? l.totalCentimos : l.importeCentimos)}</td></tr>`;
    })
    .join('');
}

function tituloDeImporte(d: DetallePublico): string {
  if (d.igvPorcentaje <= 0) return 'Importe';
  return d.conOpciones ? 'Importe con IGV' : 'Importe sin IGV';
}

function tablaDeLineas(d: DetallePublico, conOpciones: boolean): string {
  return `<table><thead><tr><th>Descripción</th><th class="der">Cantidad</th><th class="der">${tituloDeImporte(d)}</th></tr></thead><tbody>${filasDeLineas(d, conOpciones)}</tbody></table>`;
}

function totales(d: DetallePublico): string {
  const conIgv = d.igvPorcentaje > 0;
  if (d.conOpciones) return `<p class="nota">Estas líneas son opciones: puedes elegir una o varias.${conIgv ? ` El importe de cada una ya incluye su IGV (${d.igvPorcentaje} %).` : ''}</p>`;
  // Sin IGV (no se factura) no hay desglose: solo el total.
  const desglose = conIgv ? `<div><span>Subtotal</span><span>${formatearSoles(d.subtotalCentimos)}</span></div><div><span>IGV (${d.igvPorcentaje} %)</span><span>${formatearSoles(d.igvCentimos)}</span></div>` : '';
  return `<div class="totales">${desglose}<div class="total"><span>Total${d.igvPorcentaje > 0 ? ' con IGV' : ''}</span><span>${formatearSoles(d.totalCentimos)}</span></div></div>`;
}

function condiciones(d: DetallePublico): string {
  if (d.condiciones.length === 0) return '';
  const items = d.condiciones.map((c) => `<dt>${escapar(c.etiqueta)}</dt><dd>${escapar(c.valor)}</dd>`).join('');
  return `<section class="hoja"><h3>Condiciones</h3><dl>${items}</dl></section>`;
}

function formularioDeRespuesta(d: DetallePublico, ruta: string): string {
  const tabla = d.conOpciones ? `<h3>Elige lo que apruebas</h3>${tablaDeLineas(d, true)}` : '';
  const aprobar = `<form method="post" action="${escapar(ruta)}/aprobar">${tabla}<button type="submit">${d.conOpciones ? 'Aprobar lo elegido' : 'Aprobar cotización'}</button></form>`;
  const rechazar = `<form method="post" action="${escapar(ruta)}/rechazar"><h3>¿No te conviene?</h3><label for="nota" class="nota">Cuéntanos por qué (opcional)</label><textarea id="nota" name="nota" maxlength="300"></textarea><button type="submit" class="secundario">Rechazar cotización</button></form>`;
  return `<section class="hoja sin-imprimir">${aprobar}</section><section class="hoja sin-imprimir">${rechazar}</section>`;
}

export type OpcionesDePagina = { ruta: string; aviso?: CodigoDeAviso; paraImprimir?: boolean };

/** La cotización completa. `ruta` es la ruta pública sin dominio (`/api/v1/c/<token>`), ya segura para un atributo. */
export function paginaDeCotizacion(d: DetallePublico, o: OpcionesDePagina): string {
  const est = ETIQUETA_DE_ESTADO[d.estado] ?? { texto: d.estado, clase: '' };
  const pares = [['Cliente', d.cliente ?? ''], ['Referencia', d.titulo], ['Válida hasta', dia(d.validaHasta)]].filter(([, v]) => v);
  const datos = pares.map(([k, v]) => `<dt>${escapar(k)}</dt><dd>${escapar(v)}</dd>`).join('');
  const decide = d.puedeDecidir && !o.paraImprimir;
  const aviso = o.aviso ? `<p class="aviso" role="status">${escapar(AVISOS[o.aviso])}</p>` : '';
  const enlaceImprimir = o.paraImprimir ? '' : `<p class="nota sin-imprimir"><a href="${escapar(o.ruta)}/imprimir">Versión para imprimir o guardar como PDF</a></p>`;
  const pie = d.empresa.pie ? `<p class="nota">${escapar(d.empresa.pie)}</p>` : '';
  const cuerpo = [
    aviso,
    encabezado(d.empresa),
    `<section class="hoja"><h2>Cotización ${escapar(d.codigo)}</h2><span class="estado ${est.clase}">${escapar(est.texto)}</span><dl>${datos}</dl>${decide && d.conOpciones ? '' : tablaDeLineas(d, false)}${totales(d)}${enlaceImprimir}</section>`,
    condiciones(d),
    decide ? formularioDeRespuesta(d, o.ruta) : '',
    `<section class="hoja">${pie}<p class="nota">Cotización, no válida como comprobante de pago.</p></section>`,
  ].join('');
  return documento({ titulo: `Cotización ${d.codigo} · ${d.empresa.razonSocial}`, cuerpo });
}
