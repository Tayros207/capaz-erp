import { documento, escapar } from '../../../core/publico/pagina.js';
import { PASOS_DE_SEGUIMIENTO, type DetalleDeSeguimiento } from '../domain/seguimiento.js';

// La página que ve el cliente: sin JavaScript y con TODO texto externo escapado. Solo entra el `DetalleDeSeguimiento`.

const ESTILO = `
.pasos{list-style:none;margin:16px 0 0;padding:0;display:grid;grid-template-columns:repeat(4,1fr);gap:6px}
.pasos li{border-top:6px solid var(--linea);padding-top:6px;font-size:.8125rem;line-height:1.3;color:var(--suave)}
.pasos li.hecho{border-color:var(--acento);color:var(--texto)}.pasos li[aria-current]{font-weight:700}
.grande{font-size:1.375rem;font-weight:700;margin:8px 0 0}
`;

const dia = (v: string | null): string => {
  const m = v ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(v) : null;
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

function encabezado(e: DetalleDeSeguimiento['empresa']): string {
  const logo = e.logo ? `<img src="${escapar(e.logo)}" alt="">` : '';
  const datos = [e.direccion, e.telefono].filter(Boolean).map((x) => `<p>${escapar(x)}</p>`).join('');
  return `<section class="hoja empresa">${logo}<div><h1>${escapar(e.razonSocial)}</h1>${datos}</div></section>`;
}

function avance(d: DetalleDeSeguimiento): string {
  if (d.paso === null) return '<p class="grande">Este pedido fue cancelado.</p>';
  const actual = d.paso;
  const pasos = PASOS_DE_SEGUIMIENTO.map((p, i) => `<li class="${i <= actual ? 'hecho' : ''}"${i === actual ? ' aria-current="step"' : ''}>${escapar(p.nombre)}</li>`).join('');
  const frase = PASOS_DE_SEGUIMIENTO[actual]?.frase ?? '';
  const entrega = d.entregaEl && PASOS_DE_SEGUIMIENTO[actual]?.estado !== 'entregado' ? `<p>Fecha de entrega: <strong>${escapar(dia(d.entregaEl))}</strong></p>` : '';
  return `<p class="grande">${escapar(frase)}</p>${entrega}<ol class="pasos">${pasos}</ol>`;
}

export function paginaDeSeguimiento(d: DetalleDeSeguimiento): string {
  const filas = d.lineas.map((l) => `<tr><td>${escapar(l.descripcion)}</td><td class="der">${escapar(l.cantidad)}</td></tr>`).join('');
  const dudas = d.empresa.telefono ? `¿Alguna duda? Llámanos al ${escapar(d.empresa.telefono)}. ` : '';
  const cuerpo = [
    encabezado(d.empresa),
    `<section class="hoja"><h2>Pedido ${escapar(d.codigo)}</h2>${avance(d)}</section>`,
    `<section class="hoja"><h3>Lo que pediste</h3><table><thead><tr><th>Descripción</th><th class="der">Cantidad</th></tr></thead><tbody>${filas}</tbody></table></section>`,
    `<p class="nota">${dudas}Vuelve a abrir este enlace cuando quieras ver cómo va.</p>`,
  ].join('');
  return documento({ titulo: `Pedido ${d.codigo} · ${d.empresa.razonSocial}`, cuerpo, estilo: ESTILO });
}

/** La misma página para un enlace inventado, vencido o desactivado: no se distingue. */
export const paginaDeSeguimientoNoDisponible = (): string =>
  documento({ titulo: 'Enlace no disponible', cuerpo: '<section class="hoja"><h2>Este enlace ya no está disponible</h2><p class="nota">Pídele a quien te lo envió uno nuevo.</p></section>' });
