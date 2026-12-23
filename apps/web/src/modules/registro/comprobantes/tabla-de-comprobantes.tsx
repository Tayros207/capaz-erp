import { useRef, useState } from 'react';
import { formatearSoles, NOMBRES_DE_COMPROBANTE, pideRucDelComprador, type ComprobanteDto, type PoliticaFiscal, type Regimen, type TipoDeComprobante } from '@capaz/shared';
import { crearCliente } from '../../../core/clientes/api.ts';
import { CasillaDeRuc, LineaDeSustento } from '../../../core/sustento/linea-de-sustento.tsx';
import { esProveedorNuevoRus, useProveedorNuevoRus } from '../../../core/sustento/nuevo-rus.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { notificar } from '../../../shared/ui/notificar.ts';
import { SelectorDeRegistro } from '../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../api.ts';
import type { FilaDeRegistro } from '../contador/declaracion/registros.ts';
import { mensajeDeRechazo } from '../logica.ts';
import { avisoDeParecida, avisoDeReemplazo, facturaParecida, type FacturaParecida } from './parecidas.ts';
import {
  agruparPorComprobante, argumentosDeGrupo, erroresDeGrupos, estaVacia, filaNueva, gruposConFilasIguales, gruposParaAnotar, pideTercero, repartoDeTotal, siguienteDe, siguienteDeVentas, tipoSugerido, TIPOS_EN_TABLA, validarFila,
  type ErroresDeFila, type FilaRapida, type Grupo, type SentidoDeFila,
} from './filas.ts';

// La tabla de entrada rápida de comprobantes: una tarjeta por línea, con lo que ya llevan en su hoja de cálculo. La usan
// Compras y Ventas. Cada comprobante se anota con `comprobante_registrar`, uno por uno: los buenos quedan guardados aunque otro falle.
// La tasa de IGV, las reglas de serie y el plazo vienen de la política de la empresa: aquí no se cambian.

type Props = {
  sentido: SentidoDeFila;
  /** Mes de declaración que se está anotando (`AAAA-MM`). */
  mes: string;
  /** Lo ya anotado en el registro del mes, para compararlo con su hoja. */
  registro: readonly FilaDeRegistro[];
  /** Todos los comprobantes anotados: de ahí sale el número que sigue en ventas. */
  anotados: readonly ComprobanteDto[];
  politica: PoliticaFiscal;
  /** Día con que arranca la primera fila. */
  fechaInicial: string;
  /** Con lo que se acaba de anotar: si es una sola compra, la pantalla sigue con su almacén y su pago. */
  alAnotar: (anotados: readonly ComprobanteDto[]) => void;
};

const TEXTOS = {
  compra: { titulo: 'Anotar las compras del mes', tercero: 'Proveedor', crear: 'Crear proveedor', unidad: 'compra', unidades: 'compras', placeholderDeTercero: 'Escribe el nombre', sinResultados: 'Ninguno se parece: créalo con el nombre.' },
  venta: { titulo: 'Anotar las ventas del mes', tercero: 'Cliente', crear: 'Crear cliente', unidad: 'venta', unidades: 'ventas', placeholderDeTercero: 'Escribe el nombre', sinResultados: 'Ninguno se parece: créalo con el nombre.' },
} as const;

type Resultado = { guardadas: Set<number>; fallos: Map<number, string>; ultimo: Grupo | null; anotados: ComprobanteDto[] };

/** Uno por uno y en orden: el que falla no frena a los demás. Los fallos se marcan en todas las filas del comprobante. */
async function anotarGrupos(grupos: readonly Grupo[], contexto: { sentido: SentidoDeFila; mes: string; tasaIgv: number }): Promise<Resultado> {
  const resultado: Resultado = { guardadas: new Set(), fallos: new Map(), ultimo: null, anotados: [] };
  for (const g of grupos) {
    // La boleta de un proveedor del Nuevo RUS no lleva IGV: todo el total es costo.
    const sinIgv = contexto.sentido === 'compra' && pideRucDelComprador(g.tipo) && (await esProveedorNuevoRus(g.tercero?.id));
    const r = await llamar('comprobante_registrar', argumentosDeGrupo(g, sinIgv ? { ...contexto, tasaIgv: 0 } : contexto));
    if (r.ok && 'datos' in r) {
      for (const f of g.filas) resultado.guardadas.add(f.id);
      resultado.ultimo = g;
      resultado.anotados.push(r.datos);
    } else if ('error' in r) for (const f of g.filas) resultado.fallos.set(f.id, mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }
  return resultado;
}

type PropsDeFila = {
  sentido: SentidoDeFila;
  fila: FilaRapida;
  errores: ErroresDeFila;
  tasaIgv: number;
  regimen: Regimen;
  esUltima: boolean;
  alCambiar: (cambio: Partial<FilaRapida>) => void;
  alQuitar: () => void;
  alAgregar: () => void;
  /** La factura de Compras que ya tiene este número, si la hay. */
  parecida: FacturaParecida | null;
};

function AvisoDeParecida({ parecida }: { parecida: FacturaParecida | null }) {
  if (!parecida) return null;
  const { tono, texto } = avisoDeParecida(parecida);
  return <p role="status" className={`rounded-control border p-2 text-sm ${tono === 'aviso' ? 'border-aviso/25 bg-aviso/10 text-aviso' : 'border-borde text-texto-suave'}`}>{texto}</p>;
}

function TarjetaDeFila({ sentido, fila: f, errores, tasaIgv, regimen, esUltima, alCambiar, alQuitar, alAgregar, parecida }: PropsDeFila) {
  const t = TEXTOS[sentido];
  const pideRuc = sentido === 'compra' && pideRucDelComprador(f.tipo);
  const nuevoRus = useProveedorNuevoRus(f.tercero?.id, pideRuc);
  const reparto = f.total !== null && f.total > 0 ? repartoDeTotal(f.total, pideRuc && nuevoRus ? 0 : tasaIgv) : null;
  const crear = async (nombre: string) => {
    const r = await crearCliente({ nombre, tipo: sentido === 'compra' ? 'proveedor' : 'cliente' });
    if (r.ok && 'datos' in r) alCambiar({ tercero: { id: r.datos.id, nombre: r.datos.nombre }, fallo: '' });
    else if ('error' in r) alCambiar({ fallo: `No se pudo crear: ${mensajeDeRechazo(r.error.codigo, r.error.mensaje)}` });
  };
  return (
    <li className="flex flex-col gap-3 rounded-control border border-borde p-3">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Campo etiqueta="Fecha" type="date" value={f.fecha} error={errores.fecha} onChange={(e) => alCambiar({ fecha: e.target.value })} />
        <CampoSelect etiqueta="Tipo" value={f.tipo} ayuda={f.tipoElegido ? undefined : 'Sale de la serie.'} onChange={(e) => alCambiar({ tipo: e.target.value as TipoDeComprobante, tipoElegido: true })}>
          {TIPOS_EN_TABLA[sentido].map((tipo) => <option key={tipo} value={tipo}>{tipo} · {NOMBRES_DE_COMPROBANTE[tipo]}</option>)}
        </CampoSelect>
        <Campo etiqueta="Serie y número" value={f.comprobante} error={errores.comprobante} maxLength={41} placeholder={sentido === 'venta' ? 'E001-908' : 'F001-1234'} onChange={(e) => alCambiar({ comprobante: e.target.value })} />
        <div className="lg:col-span-2">
          <SelectorDeRegistro
            etiqueta={pideTercero(f.tipo, sentido) ? t.tercero : `${t.tercero} (opcional)`} valor={f.tercero} alCambiar={(tercero) => alCambiar({ tercero })} buscar={buscarContactos} error={errores.tercero}
            placeholder={t.placeholderDeTercero} textoSinResultados={t.sinResultados} alCrear={(nombre) => void crear(nombre)} textoCrear={t.crear}
          />
        </div>
        <CampoMonto
          etiqueta="Total con IGV" valor={f.total} error={errores.total} alCambiar={(total) => alCambiar({ total })}
          onKeyDown={(e) => { if (e.key === 'Enter' && esUltima) { e.preventDefault(); alAgregar(); } }}
        />
      </div>
      <AvisoDeParecida parecida={parecida} />
      {pideRuc ? (
        <div className="flex flex-col gap-2">
          <CasillaDeRuc marcada={f.conRuc} alCambiar={(conRuc) => alCambiar({ conRuc })} />
          <LineaDeSustento tipo={f.tipo} conRucDelComprador={f.conRuc} proveedorEsNuevoRus={nuevoRus} regimen={regimen} />
        </div>
      ) : null}
      <Campo etiqueta="Descripción (opcional)" value={f.descripcion} maxLength={500} placeholder={sentido === 'venta' ? '01 millar de etiquetas adhesivas' : '260 pliegos de papel bond'} onChange={(e) => alCambiar({ descripcion: e.target.value })} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texto-suave">{reparto ? `Base ${formatearSoles(reparto.base)} · IGV ${formatearSoles(reparto.igv)}` : 'Escribe el total y Capaz separa la base y el IGV.'}</p>
        <Boton variante="fantasma" aria-label="Quitar esta fila" onClick={alQuitar}>Quitar</Boton>
      </div>
      {f.fallo ? <p role="alert" className="text-sm font-medium text-peligro">{f.fallo}</p> : null}
    </li>
  );
}

/** Las filas que son un mismo comprobante, dichas en voz alta para que se vea qué se va a anotar. */
function AvisoDeAgrupadas({ grupos }: { grupos: readonly Grupo[] }) {
  const varias = grupos.filter((g) => g.filas.length > 1);
  if (varias.length === 0) return null;
  return (
    <ul role="status" className="m-0 flex list-none flex-col gap-1 rounded-control border border-borde bg-superficie-alta p-2 text-sm text-texto-suave">
      {varias.map((g) => <li key={`${g.serie}-${g.numero}-${g.tercero?.id ?? ''}`}>{g.serie}-{g.numero} está en {g.filas.length} filas: se anota como un solo comprobante por <span className="font-medium tabular-nums text-texto">{formatearSoles(g.total)}</span>.</li>)}
    </ul>
  );
}

/** Dos filas iguales en el mismo comprobante: se suman las dos, así que puede que una sea de más. */
function AvisoDeFilasIguales({ grupos }: { grupos: readonly Grupo[] }) {
  const iguales = gruposConFilasIguales(grupos);
  if (iguales.length === 0) return null;
  return (
    <ul role="status" className="m-0 flex list-none flex-col gap-1 rounded-control border border-aviso/25 bg-aviso/10 p-2 text-sm text-aviso">
      {iguales.map((g) => <li key={`${g.serie}-${g.numero}-${g.tercero?.id ?? ''}`}>{g.serie}-{g.numero} tiene filas con el mismo importe y la misma descripción: se suman las dos. Si una se copió de más, quítala para que el total y el IGV no queden inflados.</li>)}
    </ul>
  );
}

export function TablaDeComprobantes({ sentido, mes, registro, anotados, politica, fechaInicial, alAnotar }: Props) {
  const t = TEXTOS[sentido];
  const primero = sentido === 'venta' ? siguienteDeVentas(anotados, '01') : '';
  const siguiente = useRef(2);
  const [filas, setFilas] = useState<FilaRapida[]>(() => [filaNueva(1, fechaInicial, '01', primero)]);
  const [errores, setErrores] = useState<Record<number, ErroresDeFila>>({});
  const [guardando, setGuardando] = useState(false);
  const tasaIgv = politica.tasaIgvMilesimas;

  const siguienteFila = (prev: readonly FilaRapida[]): FilaRapida => {
    const ultima = prev.at(-1);
    return filaNueva(siguiente.current++, ultima?.fecha ?? fechaInicial, ultima?.tipo ?? '01', sentido === 'venta' && ultima ? siguienteDe(ultima.comprobante) : '');
  };
  const agregar = () => setFilas((prev) => [...prev, siguienteFila(prev)]);
  const cambiar = (id: number, cambio: Partial<FilaRapida>) =>
    setFilas((prev) => prev.map((f) => {
      if (f.id !== id) return f;
      const nueva = { ...f, ...cambio };
      return { ...nueva, tipo: tipoSugerido(nueva, politica.reglasDeSerie, sentido) };
    }));
  const quitar = (id: number) => setFilas((prev) => (prev.length === 1 ? [filaNueva(siguiente.current++, prev[0]?.fecha ?? fechaInicial)] : prev.filter((f) => f.id !== id)));
  const llenas = filas.filter((f) => !estaVacia(f));
  const grupos = agruparPorComprobante(llenas, sentido);

  async function anotarTodas() {
    const contexto = { sentido, mes, mesesParaUsarCredito: politica.mesesParaUsarCredito };
    const revisadas = new Map<number, ErroresDeFila>(llenas.map((f) => [f.id, validarFila(f, contexto)]));
    for (const [id, e] of erroresDeGrupos(grupos)) revisadas.set(id, { ...revisadas.get(id), ...e });
    setErrores(Object.fromEntries(revisadas));
    const listos = gruposParaAnotar(llenas, revisadas, sentido);
    if (listos.length === 0) return;
    setGuardando(true);
    const { guardadas, fallos, ultimo, anotados: nuevos } = await anotarGrupos(listos, { sentido, mes, tasaIgv });
    setGuardando(false);
    setFilas((prev) => {
      const resto = prev.filter((f) => !guardadas.has(f.id)).map((f) => ({ ...f, fallo: fallos.get(f.id) ?? f.fallo }));
      if (resto.length > 0) return resto;
      return [{ ...siguienteFila(prev), comprobante: sentido === 'venta' && ultimo ? siguienteDe(`${ultimo.serie}-${ultimo.numero}`) : '', sugerido: sentido === 'venta' && ultimo ? siguienteDe(`${ultimo.serie}-${ultimo.numero}`) : '' }];
    });
    const guardados = listos.filter((g) => g.filas.every((f) => guardadas.has(f.id)));
    const anotadas = guardados.length;
    if (anotadas > 0) {
      notificar(anotadas === 1 ? `${t.unidad[0]?.toUpperCase()}${t.unidad.slice(1)} anotada.` : `${anotadas} ${t.unidades} anotadas.`, 'exito');
      // `registro` es el de antes de anotar: ahí todavía estaba la factura de Compras que lo anotado reemplaza.
      for (const g of guardados) {
        const parecida = facturaParecida({ comprobante: `${g.serie}-${g.numero}`, tercero: g.tercero }, registro);
        if (parecida?.mismoProveedor) notificar(avisoDeReemplazo(parecida.factura), 'info');
      }
      alAnotar(nuevos);
    }
  }

  const cuantas = grupos.length;
  return (
    <section aria-labelledby={`rapidas-${sentido}-${mes}`} className="flex flex-col gap-3">
      <h3 id={`rapidas-${sentido}-${mes}`} className="text-sm font-semibold text-texto">{t.titulo}</h3>
      <details className="text-sm text-texto-suave">
        <summary className="cursor-pointer font-medium text-accion">¿Cómo se llena?</summary>
        <p className="mt-1">
          Una tarjeta por línea de tu hoja. Escribe la serie y el número como salen en el papel y el total con IGV: Capaz separa la base y el IGV al {tasaIgv / 1000} % (la tasa de tu empresa) y deduce el tipo por la serie.
          {' '}Si una factura tiene varias líneas, repite su serie y número en cada una: se anota como un solo comprobante. Con Enter en el total se abre otra fila.
        </p>
      </details>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {filas.map((f, i) => (
          <TarjetaDeFila key={f.id} sentido={sentido} fila={f} errores={errores[f.id] ?? {}} tasaIgv={tasaIgv} regimen={politica.regimen} esUltima={i === filas.length - 1} alCambiar={(c) => cambiar(f.id, c)} alQuitar={() => quitar(f.id)} alAgregar={agregar} parecida={facturaParecida(f, registro)} />
        ))}
      </ul>
      <AvisoDeAgrupadas grupos={grupos} />
      <AvisoDeFilasIguales grupos={grupos} />
      <div className="flex flex-wrap gap-2">
        <Boton onClick={agregar}>Agregar fila</Boton>
        <Boton variante="primario" cargando={guardando} disabled={cuantas === 0 && llenas.length === 0} onClick={() => void anotarTodas()}>{cuantas > 1 ? `Anotar ${cuantas} ${t.unidades}` : `Anotar ${t.unidad}`}</Boton>
      </div>
    </section>
  );
}
