// La hoja de toda página pública: español, sin JavaScript y con TODO texto externo escapado.

const ENTIDADES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
/** Escapa para texto y para valores de atributo entre comillas. */
export const escapar = (v: string | number | null | undefined): string => String(v ?? '').replace(/[&<>"'`]/g, (c) => ENTIDADES[c]!);

/** Sin scripts, sin marcos y sin nada de fuera: va en `Content-Security-Policy`. */
export const POLITICA_DE_CONTENIDO = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

const ESTILO = `
:root{color-scheme:light dark;--fondo:#f4f5f7;--hoja:#fff;--texto:#1c2430;--suave:#5b6675;--linea:#dde1e7;--acento:#0e6b73;--acento-texto:#fff;--bien:#146c43;--mal:#a12b2b}
@media (prefers-color-scheme:dark){:root{--fondo:#12161c;--hoja:#1b212a;--texto:#eceff3;--suave:#a5afbd;--linea:#2e3743;--acento:#4cc3cc;--acento-texto:#06292c;--bien:#5fd195;--mal:#f08a8a}}
*{box-sizing:border-box}body{margin:0;background:var(--fondo);color:var(--texto);font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
main{max-width:760px;margin:0 auto;padding:16px}
.hoja{background:var(--hoja);border:1px solid var(--linea);border-radius:12px;padding:20px;margin-bottom:16px}
.empresa{display:flex;gap:14px;align-items:center}.empresa img{max-height:56px;max-width:140px;object-fit:contain}
.empresa h1{font-size:1.1rem;margin:0}.empresa p{margin:0;color:var(--suave);font-size:.875rem}
h2{font-size:1.25rem;margin:0 0 4px}h3{font-size:1rem;margin:0 0 8px}
.estado{display:inline-block;padding:2px 10px;border-radius:999px;border:1px solid var(--linea);font-size:.8125rem;color:var(--suave)}
.estado.aprobada{color:var(--bien);border-color:var(--bien)}.estado.mala{color:var(--mal);border-color:var(--mal)}
dl{display:grid;grid-template-columns:max-content 1fr;gap:4px 14px;margin:12px 0 0}dt{color:var(--suave)}dd{margin:0}
table{width:100%;border-collapse:collapse;margin-top:8px}th,td{padding:8px 6px;border-bottom:1px solid var(--linea);text-align:left;vertical-align:top}
th{font-size:.8125rem;color:var(--suave);font-weight:600}.der{text-align:right;white-space:nowrap}
.totales{margin-top:12px;margin-left:auto;max-width:300px}.totales div{display:flex;justify-content:space-between;padding:3px 0}.totales .total{font-weight:700;font-size:1.125rem;border-top:2px solid var(--linea);margin-top:4px;padding-top:8px}
.nota{color:var(--suave);font-size:.875rem}
.aviso{border-left:4px solid var(--acento);padding:10px 14px;background:var(--hoja);border-radius:6px;margin-bottom:16px}
label.opcion{display:flex;gap:10px;align-items:flex-start}input[type=checkbox]{width:20px;height:20px;margin-top:2px}
textarea{width:100%;min-height:84px;font:inherit;color:inherit;background:var(--fondo);border:1px solid var(--linea);border-radius:8px;padding:10px}
button{font:inherit;font-weight:600;min-height:48px;padding:10px 20px;border-radius:10px;border:1px solid var(--acento);cursor:pointer;width:100%;margin-top:12px;background:var(--acento);color:var(--acento-texto)}
button.secundario{background:transparent;color:var(--texto);border-color:var(--linea)}
button:focus-visible,a:focus-visible,textarea:focus-visible,input:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
a{color:var(--acento)}
@media (min-width:640px){main{padding:32px 16px}.hoja{padding:28px}button{width:auto}}
@media print{@page{margin:0}body{background:#fff;color:#000}main{max-width:none;padding:12mm 11mm;-webkit-box-decoration-break:clone;box-decoration-break:clone}.hoja{border:0;padding:0;border-radius:0}.sin-imprimir{display:none!important}:root{--linea:#bbb;--suave:#444}}
`;

export const documento = ({ titulo, cuerpo, estilo = '' }: { titulo: string; cuerpo: string; estilo?: string }): string =>
  `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>${escapar(titulo)}</title><style>${ESTILO}${estilo}</style></head><body><main>${cuerpo}</main></body></html>`;

export const paginaDeEspera = (): string =>
  documento({ titulo: 'Demasiados intentos', cuerpo: '<section class="hoja"><h2>Demasiados intentos</h2><p class="nota">Espera un minuto e inténtalo de nuevo.</p></section>' });

export const paginaDeError = (): string =>
  documento({ titulo: 'No pudimos atenderte', cuerpo: '<section class="hoja"><h2>No pudimos atenderte</h2><p class="nota">Inténtalo de nuevo en unos minutos.</p></section>' });
