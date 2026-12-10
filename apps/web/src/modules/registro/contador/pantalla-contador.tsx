import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { formatearSoles, REGIMENES, type Regimen, type Yo } from '@capaz/shared';
import { accesoA } from '../../../shared/sesion/acceso.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { Cifra, GrupoDeCifras } from '../../../shared/ui/cifra.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { confirmar } from '../../../shared/ui/confirmar.ts';
import { notificar } from '../../../shared/ui/notificar.ts';
import { diaEnZona } from '../logica.ts';
import { cargarExtras, cargarMes, type Datos } from './cargar.ts';
import { sinTransferencias } from './desglose.ts';
import { PanelDeDeclaracion } from './declaracion/panel-declaracion.tsx';
import type { OpcionesDeDeclaracion } from './declaracion/hojas-de-declaracion.ts';
import { pendientesDeCompletar } from './pendientes.ts';
import { resumirMes, type Parte } from './logica.ts';

const CLAVE_DE_REGIMEN = 'capaz.contador.regimen';

/** El régimen se recuerda en este navegador; por defecto, MYPE Tributario. */
function regimenGuardado(): Regimen {
  const guardado = typeof localStorage === 'undefined' ? null : localStorage.getItem(CLAVE_DE_REGIMEN);
  return REGIMENES.find((r) => r === guardado) ?? 'rmt';
}

/** Al pedir el archivo se lee lo demás (saldos, ventas, facturas, RUC, comprobantes) y recién ahí se descarga el generador de Excel. */
async function descargarExcel(datos: Datos, mes: string, yo: Yo, declaracion: OpcionesDeDeclaracion): Promise<void> {
  try {
    const [extras, { descargarLibro }, { hojasDelMes, declaracionDelMes }] = await Promise.all([cargarExtras(mes, datos, yo), import('../../../shared/formato/xlsx/libro.ts'), import('./hojas.ts')]);
    const urgentes = declaracionDelMes({ mes, movimientos: datos.movimientos, extras, declaracion })?.alertas.filter((a) => a.nivel === 'bloqueante') ?? [];
    if (urgentes.length > 0) {
      const sigue = await confirmar('Hay cosas por revisar', `${urgentes.map((a) => `• ${a.texto}`).join('\n')}\n\nEl Excel las lista en la hoja «Revisar antes de declarar». ¿Descargarlo igual?`, { textoConfirmar: 'Descargar igual' });
      if (!sigue) return;
    }
    descargarLibro(`contador-${mes}.xlsx`, hojasDelMes({ ...datos, extras, empresa: yo.empresa?.nombre ?? '', mes, declaracion }));
    if (extras.avisos.length > 0) notificar(`El Excel salió con avisos: ${extras.avisos.join(' ')}`, 'aviso');
  } catch {
    notificar('No pudimos preparar el Excel. Vuelve a intentarlo.', 'error');
  }
}

function BotonDeDescarga({ datos, mes, yo, declaracion }: { datos: Datos; mes: string; yo: Yo; declaracion: OpcionesDeDeclaracion }) {
  const [preparando, setPreparando] = useState(false);
  const descargar = async () => {
    setPreparando(true);
    await descargarExcel(datos, mes, yo, declaracion);
    setPreparando(false);
  };
  return (
    <div>
      <Boton variante="primario" tamano="grande" cargando={preparando} disabled={datos.movimientos.length === 0 && datos.deudas.length === 0} onClick={() => void descargar()}>
        <Download aria-hidden className="size-4" />{preparando ? 'Preparando el Excel…' : 'Descargar el Excel del mes'}
      </Boton>
    </div>
  );
}

function Lista({ titulo, partes }: { titulo: string; partes: Parte[] }) {
  if (partes.length === 0) return null;
  return (
    <section className="flex flex-col gap-1 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 className="font-titulo font-semibold text-texto">{titulo}</h2>
      <ul className="flex list-none flex-col divide-y divide-borde p-0">
        {partes.map((p) => <li key={p.nombre} className="flex justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 break-words">{p.nombre}</span><span className="font-medium whitespace-nowrap tabular-nums">{formatearSoles(p.centimos)}</span></li>)}
      </ul>
    </section>
  );
}

/** Lo que falta en lo anotado, a la vista antes de descargar: es más fácil completarlo ahora que explicarlo después. */
function AntesDeMandarlo({ datos }: { datos: Datos }) {
  const lista = pendientesDeCompletar(sinTransferencias(datos.movimientos));
  if (lista.length === 0) return null;
  return (
    <section aria-labelledby="antes-de-mandarlo" className="flex flex-col gap-1 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 id="antes-de-mandarlo" className="font-titulo font-semibold text-texto">Antes de mandárselo a tu contador</h2>
      <p className="text-sm text-texto-suave">Esto falta en lo anotado del mes. El Excel también lo lista al final del resumen.</p>
      <ul className="flex list-none flex-col divide-y divide-borde p-0">
        {lista.map((p) => (
          <li key={p.texto} className="flex flex-col gap-0.5 py-1.5 text-sm sm:flex-row sm:justify-between sm:gap-3">
            <span className="min-w-0 break-words">{p.texto}</span>
            {p.centimos === null ? null : <span className="font-medium whitespace-nowrap tabular-nums">{p.veces} · {formatearSoles(p.centimos)}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Contenido({ datos, mes, yo }: { datos: Datos; mes: string; yo: Yo }) {
  const [declaracion, setDeclaracion] = useState<OpcionesDeDeclaracion>(() => ({ regimen: regimenGuardado(), saldoAFavorCentimos: 0 }));
  const cambiarDeclaracion = (o: OpcionesDeDeclaracion) => {
    localStorage.setItem(CLAVE_DE_REGIMEN, o.regimen);
    setDeclaracion(o);
  };
  const r = resumirMes(datos.movimientos);
  const debenCentimos = datos.deudas.filter((d) => d.tipo === 'por_cobrar').reduce((s, d) => s + d.saldoCentimos, 0);
  const debesCentimos = datos.deudas.filter((d) => d.tipo === 'por_pagar').reduce((s, d) => s + d.saldoCentimos, 0);
  return (
    <>
      {datos.completo ? null : <p role="alert" className="text-sm text-aviso">Hay más de 2,000 filas: la descarga no está completa.</p>}
      <GrupoDeCifras etiqueta="El mes en cifras">
        <Cifra etiqueta="Entró" valor={formatearSoles(r.ingresosCentimos)} tono="exito" />
        <Cifra etiqueta="Salió" valor={formatearSoles(r.egresosCentimos)} tono="aviso" />
        <Cifra etiqueta="Quedó" valor={formatearSoles(r.resultadoCentimos)} tono={r.resultadoCentimos < 0 ? 'peligro' : 'neutro'} />
      </GrupoDeCifras>
      <AntesDeMandarlo datos={datos} />
      <PanelDeDeclaracion key={mes} datos={datos} mes={mes} yo={yo} opciones={declaracion} alCambiarOpciones={cambiarDeclaracion} />
      <BotonDeDescarga key={mes} datos={datos} mes={mes} yo={yo} declaracion={declaracion} />
      <p className="text-sm text-texto-suave">Hoy te deben {formatearSoles(debenCentimos)} y debes {formatearSoles(debesCentimos)}. El Excel trae el resumen, la caja y bancos con sus saldos, las ventas, las facturas de compra, el registro de ventas y de compras, la liquidación del IGV y la renta, los totales por día, cliente, proveedor y cuenta, y lo que te deben y lo que debes.</p>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <Lista titulo="De dónde entró" partes={r.ingresos} />
        <Lista titulo="En qué se gastó" partes={r.egresos} />
        <Lista titulo="Cómo te pagaron" partes={r.medios} />
      </div>
    </>
  );
}

/** El resumen del mes para entregar al contador. Es lo anotado en Finanzas: no reemplaza a los comprobantes. */
export function PantallaContador() {
  const yo = useYo();
  const ve = !!yo && accesoA(yo, 'registro') !== null;
  const [mes, setMes] = useState(() => {
    // Se empieza en el mes anterior: es el que el contador suele pedir.
    const [a, m] = diaEnZona(new Date()).split('-').map(Number) as [number, number];
    return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7);
  });
  const q = useQuery({ queryKey: ['registro', 'contador', mes], queryFn: () => cargarMes(mes), enabled: ve && /^\d{4}-\d{2}$/.test(mes) });
  if (!ve) return <EstadoVacio titulo="No tienes acceso a Finanzas" descripcion="Pide a quien administra tu empresa el permiso." icono="aviso" />;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <EncabezadoDePagina titulo="Para tu contador" />
      <div className="max-w-xs"><Campo etiqueta="Mes" type="month" value={mes} onChange={(e) => setMes(e.target.value)} /></div>
      {q.isPending ? <div aria-busy="true" aria-label="Cargando el mes" className="flex flex-col gap-2"><Esqueleto className="h-24" /><Esqueleto className="h-24" /></div> : null}
      {q.isError ? <EstadoVacio titulo="No pudimos cargar el mes" descripcion={q.error.message} icono="caja" accion={<Boton onClick={() => void q.refetch()}>Reintentar</Boton>} /> : null}
      {q.data && yo ? <Contenido datos={q.data} mes={mes} yo={yo} /> : null}
      <p className="text-xs text-texto-suave">Son los cobros y pagos anotados en Capaz. No reemplaza tus boletas, facturas ni libros contables.</p>
    </div>
  );
}
