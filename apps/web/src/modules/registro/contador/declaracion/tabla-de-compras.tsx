import { useRef, useState } from 'react';
import { formatearSoles, NOMBRES_DE_COMPROBANTE, TIPOS_DE_COMPRA, type TipoDeComprobante } from '@capaz/shared';
import { crearCliente } from '../../../../core/clientes/api.ts';
import { llamar } from '../../../../shared/api/herramientas.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { Campo } from '../../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../../shared/ui/campo-monto.tsx';
import { CampoPorcentaje } from '../../../../shared/ui/campo-porcentaje.tsx';
import { CampoSelect } from '../../../../shared/ui/campo-select.tsx';
import { notificar } from '../../../../shared/ui/notificar.ts';
import { SelectorDeRegistro } from '../../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../../api.ts';
import { mensajeDeRechazo } from '../../logica.ts';
import { argumentosDeFila, estaVacia, filaNueva, pideProveedor, repartoDeTotal, tipoSugerido, totalesDelRegistro, validarFila, type ErroresDeFila, type FilaRapida } from './filas-rapidas.ts';
import { TASA_IGV_POR_DEFECTO } from './formulario-comprobante.ts';
import type { FilaDeRegistro } from './registros.ts';

// Tabla de entrada rápida de compras: una tarjeta por comprobante, con lo que ya llevan en su hoja de cálculo.
// Cada fila se anota con `comprobante_registrar`, una por una: las buenas quedan guardadas aunque otra falle.

type Props = {
  mes: string;
  /** Registro de compras del mes: de ahí salen los totales que se comparan con su hoja. */
  compras: readonly FilaDeRegistro[];
  /** Día con que arranca la primera fila. */
  fechaInicial: string;
  alAnotar: () => void;
};

type Resultado = { guardadas: Set<number>; fallos: Map<number, string> };

/** Una por una y en orden: la que falla no frena a las demás. */
async function anotarFilas(filas: readonly FilaRapida[], tasaIgv: number | null): Promise<Resultado> {
  const resultado: Resultado = { guardadas: new Set(), fallos: new Map() };
  for (const f of filas) {
    const args = argumentosDeFila(f, tasaIgv);
    if (!args) continue;
    const r = await llamar('comprobante_registrar', args);
    if (r.ok && 'datos' in r) resultado.guardadas.add(f.id);
    else if ('error' in r) resultado.fallos.set(f.id, mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }
  return resultado;
}

type PropsDeFila = {
  fila: FilaRapida;
  errores: ErroresDeFila;
  tasaIgv: number | null;
  esUltima: boolean;
  alCambiar: (cambio: Partial<FilaRapida>) => void;
  alQuitar: () => void;
  alAgregar: () => void;
};

function TarjetaDeFila({ fila: f, errores, tasaIgv, esUltima, alCambiar, alQuitar, alAgregar }: PropsDeFila) {
  const reparto = f.total !== null && f.total > 0 ? repartoDeTotal(f.total, tasaIgv) : null;
  const crear = async (nombre: string) => {
    const r = await crearCliente({ nombre, tipo: 'proveedor' });
    if (r.ok && 'datos' in r) alCambiar({ proveedor: { id: r.datos.id, nombre: r.datos.nombre }, fallo: '' });
    else if ('error' in r) alCambiar({ fallo: `No se pudo crear el proveedor: ${mensajeDeRechazo(r.error.codigo, r.error.mensaje)}` });
  };
  return (
    <li className="flex flex-col gap-3 rounded-control border border-borde p-3">
      <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Campo etiqueta="Fecha" type="date" value={f.fecha} error={errores.fecha} onChange={(e) => alCambiar({ fecha: e.target.value })} />
        <CampoSelect etiqueta="Tipo" value={f.tipo} onChange={(e) => alCambiar({ tipo: e.target.value as TipoDeComprobante })}>
          {TIPOS_DE_COMPRA.map((t) => <option key={t} value={t}>{t} · {NOMBRES_DE_COMPROBANTE[t]}</option>)}
        </CampoSelect>
        <Campo etiqueta="Serie y número" value={f.comprobante} error={errores.comprobante} maxLength={41} placeholder="F008-27864" onChange={(e) => alCambiar({ comprobante: e.target.value, tipo: tipoSugerido(e.target.value, f.tipo) })} />
        <div className="lg:col-span-2">
          <SelectorDeRegistro
            etiqueta={pideProveedor(f.tipo) ? 'Proveedor' : 'Proveedor (opcional)'} valor={f.proveedor} alCambiar={(proveedor) => alCambiar({ proveedor })} buscar={buscarContactos} error={errores.proveedor}
            placeholder="Escribe el nombre" textoSinResultados="Ninguno se parece: créalo con el nombre." alCrear={(nombre) => void crear(nombre)} textoCrear="Crear proveedor"
          />
        </div>
        <CampoMonto
          etiqueta="Total con IGV" valor={f.total} error={errores.total} alCambiar={(total) => alCambiar({ total })}
          onKeyDown={(e) => { if (e.key === 'Enter' && esUltima) { e.preventDefault(); alAgregar(); } }}
        />
      </div>
      <Campo etiqueta="Descripción (opcional)" value={f.descripcion} maxLength={500} placeholder="260 pliegos de papel bond" onChange={(e) => alCambiar({ descripcion: e.target.value })} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texto-suave">{reparto ? `Base ${formatearSoles(reparto.base)} · IGV ${formatearSoles(reparto.igv)}` : 'Escribe el total y Capaz separa la base y el IGV.'}</p>
        <Boton variante="fantasma" aria-label="Quitar esta fila" onClick={alQuitar}>Quitar</Boton>
      </div>
      {f.fallo ? <p role="alert" className="text-sm font-medium text-peligro">{f.fallo}</p> : null}
    </li>
  );
}

function ResumenDelMes({ compras }: { compras: readonly FilaDeRegistro[] }) {
  const t = totalesDelRegistro(compras);
  return (
    <p role="status" className="rounded-control border border-borde p-2 text-sm text-texto-suave">
      Ya anotado en el mes: <strong className="font-semibold text-texto">{t.cantidad} {t.cantidad === 1 ? 'comprobante' : 'comprobantes'}</strong> · total <span className="tabular-nums">{formatearSoles(t.total)}</span> · base <span className="tabular-nums">{formatearSoles(t.base)}</span> · IGV <span className="tabular-nums">{formatearSoles(t.igv)}</span>. Compáralo con el total de tu hoja.
    </p>
  );
}

export function TablaDeCompras({ mes, compras, fechaInicial, alAnotar }: Props) {
  const siguiente = useRef(2);
  const [filas, setFilas] = useState<FilaRapida[]>(() => [filaNueva(1, fechaInicial)]);
  const [tasaIgv, setTasaIgv] = useState<number | null>(TASA_IGV_POR_DEFECTO);
  const [errores, setErrores] = useState<Record<number, ErroresDeFila>>({});
  const [guardando, setGuardando] = useState(false);

  const agregar = () => setFilas((prev) => [...prev, filaNueva(siguiente.current++, prev.at(-1)?.fecha ?? fechaInicial, prev.at(-1)?.tipo)]);
  const cambiar = (id: number, cambio: Partial<FilaRapida>) => setFilas((prev) => prev.map((f) => (f.id === id ? { ...f, ...cambio } : f)));
  const quitar = (id: number) => setFilas((prev) => (prev.length === 1 ? [filaNueva(siguiente.current++, prev[0]?.fecha ?? fechaInicial)] : prev.filter((f) => f.id !== id)));
  const llenas = filas.filter((f) => !estaVacia(f)).length;

  async function anotarTodas() {
    const revisadas = filas.filter((f) => !estaVacia(f)).map((f) => [f, validarFila(f)] as const);
    setErrores(Object.fromEntries(revisadas.map(([f, e]) => [f.id, e])));
    const buenas = revisadas.filter(([, e]) => Object.keys(e).length === 0).map(([f]) => f);
    if (buenas.length === 0) return;
    setGuardando(true);
    const { guardadas, fallos } = await anotarFilas(buenas, tasaIgv);
    setGuardando(false);
    const reemplazo = siguiente.current++;
    setFilas((prev) => {
      const resto = prev.filter((f) => !guardadas.has(f.id)).map((f) => ({ ...f, fallo: fallos.get(f.id) ?? f.fallo }));
      return resto.length > 0 ? resto : [filaNueva(reemplazo, prev.at(-1)?.fecha ?? fechaInicial)];
    });
    if (guardadas.size > 0) {
      notificar(guardadas.size === 1 ? 'Compra anotada.' : `${guardadas.size} compras anotadas.`, 'exito');
      alAnotar();
    }
  }

  return (
    <section aria-labelledby={`compras-rapidas-${mes}`} className="flex flex-col gap-3">
      <h3 id={`compras-rapidas-${mes}`} className="text-sm font-semibold text-texto">Anotar las compras del mes</h3>
      <p className="text-sm text-texto-suave">Una tarjeta por factura o boleta que recibiste. Escribe la serie y el número como salen en el papel y el total con IGV: Capaz separa la base y el IGV. Con Enter en el total se abre otra fila.</p>
      <div className="max-w-xs">
        <CampoPorcentaje etiqueta="Tasa de IGV de estas compras" valor={tasaIgv} ayuda="18 % es lo normal. Vacío: sin IGV (todo va como base)." alCambiar={setTasaIgv} />
      </div>
      <ul className="m-0 flex list-none flex-col gap-3 p-0">
        {filas.map((f, i) => (
          <TarjetaDeFila key={f.id} fila={f} errores={errores[f.id] ?? {}} tasaIgv={tasaIgv} esUltima={i === filas.length - 1} alCambiar={(c) => cambiar(f.id, c)} alQuitar={() => quitar(f.id)} alAgregar={agregar} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Boton onClick={agregar}>Agregar fila</Boton>
        <Boton variante="primario" cargando={guardando} disabled={llenas === 0} onClick={() => void anotarTodas()}>{llenas > 1 ? `Anotar ${llenas} compras` : 'Anotar compra'}</Boton>
      </div>
      <ResumenDelMes compras={compras} />
    </section>
  );
}
