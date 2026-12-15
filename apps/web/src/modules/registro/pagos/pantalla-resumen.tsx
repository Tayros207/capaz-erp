import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { datosOError } from '../../../shared/api/consultas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { Cifra, GrupoDeCifras } from '../../../shared/ui/cifra.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { verResumenDePagos } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { HistorialDePagos } from './historial-de-pagos.tsx';
import { barrasDeCategoria, monedasParaMostrar, tarjetasDeResumen, textoDelRangoDeGasto } from './logica-resumen.ts';
import { usePermisosDePagos } from './use-pagos.ts';

function GastoPorCategoria({ items, rango }: { items: Parameters<typeof barrasDeCategoria>[0]; rango: string }) {
  const barras = barrasDeCategoria(items);
  return (
    <section aria-label="Gasto por categoría" className="flex flex-col gap-3">
      <div>
        <h2 className="font-titulo text-lg font-semibold">Gasto por categoría</h2>
        <p className="text-sm text-texto-suave">Lo pagado a proveedores. {rango}.</p>
      </div>
      {barras.length === 0 ? <p className="text-texto-suave">No se pagó nada en ese período.</p> : null}
      <ul className="flex flex-col gap-3">
        {barras.map((b) => (
          <li key={b.clave} className="flex flex-col gap-1">
            <div className="flex flex-wrap justify-between gap-2 text-sm">
              <span className="font-medium">{b.categoria} <span className="font-normal text-texto-suave">· {b.ayuda}</span></span>
              <span className="font-semibold tabular-nums">{b.texto}</span>
            </div>
            <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-superficie-alta"><div className="h-full rounded-full bg-accion" style={{ width: `${b.porcentaje}%` }} /></div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Resumen de pagos (cuánto hay pendiente, aprobado, en lote, pagado y vencido; gasto por categoría) y, para quien aprueba, el historial. */
export function PantallaResumen() {
  const permisos = usePermisosDePagos();
  const [rango, setRango] = useState({ desde: '', hasta: '' });
  const conRango = !!rango.desde && !!rango.hasta && rango.desde <= rango.hasta;
  const resumen = useQuery({
    queryKey: [...CLAVE_PAGOS, 'resumen', conRango ? rango : null],
    queryFn: async () => datosOError(await verResumenDePagos(conRango ? rango : {})),
  });
  return (
    <div className="flex flex-col gap-5">
      <EncabezadoDePagina titulo="Resumen de pagos" />
      {resumen.isPending ? <div aria-busy="true" aria-label="Cargando resumen" className="flex flex-col gap-2"><Esqueleto className="h-24" /><Esqueleto className="h-24" /></div> : null}
      {resumen.isError ? <EstadoVacio titulo="No pudimos cargar el resumen" descripcion={resumen.error.message} icono="caja" accion={<Boton onClick={() => void resumen.refetch()}>Reintentar</Boton>} /> : null}
      {resumen.data ? (
        <>
          {monedasParaMostrar(resumen.data.monedas).map((m) => (
            <GrupoDeCifras key={m.moneda} etiqueta={`Cifras de pagos en ${m.moneda === 'PEN' ? 'soles' : 'dólares'}`}>
              {tarjetasDeResumen(m).map((t) => <Cifra key={t.id} etiqueta={t.etiqueta} valor={t.valor} tono={t.tono} ayuda={t.ayuda} />)}
            </GrupoDeCifras>
          ))}
          <div className="grid gap-3 sm:grid-cols-2 sm:items-end lg:max-w-xl">
            <Campo etiqueta="Gasto desde" type="date" value={rango.desde} onChange={(e) => setRango((r) => ({ ...r, desde: e.target.value }))} />
            <Campo etiqueta="Gasto hasta" type="date" value={rango.hasta} onChange={(e) => setRango((r) => ({ ...r, hasta: e.target.value }))} error={rango.desde && rango.hasta && rango.desde > rango.hasta ? 'La fecha «desde» no puede ser posterior a «hasta».' : undefined} />
          </div>
          <GastoPorCategoria items={resumen.data.gastoPorCategoria} rango={textoDelRangoDeGasto(resumen.data.gastoDesde, resumen.data.gastoHasta)} />
        </>
      ) : null}
      {permisos.aprobar ? <HistorialDePagos /> : null}
    </div>
  );
}
