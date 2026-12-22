import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { FilaDePagoDto, PagoAlPersonalDto, PagosDelPeriodoDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { usePermisosDePersonal } from './acciones.ts';
import { verPagosDelPeriodo } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { FormularioDeAcuerdo } from './formulario-de-acuerdo.tsx';
import { HistorialDePagos } from './historial-de-pagos.tsx';
import { HojaDePago } from './hoja-de-pago.tsx';
import { HojaDePagoHecho } from './hoja-de-pago-hecho.tsx';
import { HojaDePagoSuelto } from './hoja-de-pago-suelto.tsx';
import { diaEnZona } from './logica.ts';
import { porHacerDeFila, porHacerDePago, textoPorPagar, type PagoPorHacer } from './logica-pagos.ts';
import { porHacerDeSuelto } from './logica-pagos-control.ts';
import { Cargando } from './marco.tsx';
import { BarraDeVarios, ResultadoDeVarios } from './pagar-a-varios.tsx';
import { usePagarAVarios, type PagarAVarios } from './use-pagar-a-varios.ts';
import { PasoAdelantosAnteriores } from './paso-adelantos-anteriores.tsx';
import { ResumenDePagos } from './resumen-de-pagos.tsx';
import { SueltosPorPagar } from './sueltos-por-pagar.tsx';
import { AvisoDeAnteriores, TarjetaDePago } from './tarjeta-de-pago.tsx';

type Vista = 'pagar' | 'historial' | 'resumen';
const VISTAS: ReadonlyArray<{ valor: Vista; texto: string }> = [{ valor: 'pagar', texto: 'A pagar' }, { valor: 'historial', texto: 'Historial' }, { valor: 'resumen', texto: 'Resumen' }];
const vistaDe = (ver: string | null): Vista => (ver === 'historial' || ver === 'resumen' ? ver : 'pagar');

type PropsDePagar = { datos: PagosDelPeriodoDto; puedeAnular: boolean; alCorregir: (anulado: PagoAlPersonalDto) => void };

type Abierta = { id: string; modo: 'pagar' | 'acuerdo' | 'ver' };
const modoDe = (f: FilaDePagoDto): Abierta['modo'] => (f.situacion === 'sin_acuerdo' ? 'acuerdo' : f.situacion === 'pagado' ? 'ver' : 'pagar');

/** Los dos atajos: pagar a varios de un toque y un pago aparte del período. */
function Atajos({ datos, varios, alPagoSuelto }: { datos: PagosDelPeriodoDto; varios: PagarAVarios; alPagoSuelto: () => void }) {
  const bloqueado = datos.adelantosAnteriores > 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-titulo text-lg font-semibold text-texto">{textoPorPagar(datos.porPagar)}</p>
        <div className="flex flex-wrap gap-2">
          {varios.hayAQuien ? <Boton variante="primario" disabled={bloqueado} onClick={varios.empezar}>Pagar a varios</Boton> : null}
          <Boton icono="mas" onClick={alPagoSuelto}>Pago suelto</Boton>
        </div>
      </div>
      {bloqueado && varios.hayAQuien ? <p className="text-sm text-texto-suave">Para pagar a varios de un toque, primero revisa los adelantos anteriores (arriba).</p> : null}
    </div>
  );
}

/** «A pagar»: el total que falta y una tarjeta por persona. Qué hoja se abre se decide al tocar, no después. */
function APagar({ datos, puedeAnular, alCorregir }: PropsDePagar) {
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  const [anteriores, setAnteriores] = useState(false);
  const [nuevoSuelto, setNuevoSuelto] = useState(false);
  const [sueltoId, setSueltoId] = useState<string | null>(null);
  const varios = usePagarAVarios(datos.filas);
  const fila = datos.filas.find((f) => f.colaboradorId === abierta?.id) ?? null;
  const de = (modo: Abierta['modo']) => (abierta?.modo === modo ? fila : null);
  const cerrar = () => setAbierta(null);
  const porPagar = de('pagar');
  const sinAcuerdo = de('acuerdo');
  const suelto = datos.sueltosPorPagar.find((p) => p.id === sueltoId) ?? null;
  const porHacer = porPagar ? porHacerDeFila(porPagar, datos.hoy) : suelto ? porHacerDeSuelto(suelto, datos.filas.find((f) => f.colaboradorId === suelto.colaboradorId) ?? null, datos.hoy) : null;
  if (datos.filas.length === 0) return <EstadoVacio titulo="Todavía no hay a quién pagar" descripcion="Agrega a tus colaboradores en la sección Colaboradores y aquí aparecerán." icono="usuario" />;
  return (
    <div className="flex flex-col gap-4">
      {datos.adelantosAnteriores > 0 ? <AvisoDeAnteriores cantidad={datos.adelantosAnteriores} alRevisar={() => setAnteriores(true)} /> : null}
      {varios.activo ? <p className="font-titulo text-lg font-semibold text-texto">Elige a quién le pagas ahora</p> : <Atajos datos={datos} varios={varios} alPagoSuelto={() => setNuevoSuelto(true)} />}
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {datos.filas.map((f) => <TarjetaDePago key={f.colaboradorId} fila={f} seleccion={varios.seleccionDe(f)} alAbrir={() => setAbierta({ id: f.colaboradorId, modo: modoDe(f) })} />)}
      </ul>
      {varios.activo ? <BarraDeVarios varios={varios} /> : <SueltosPorPagar pagos={datos.sueltosPorPagar} alPagar={(p) => setSueltoId(p.id)} />}
      <HojaDePago porHacer={porHacer} hoy={datos.hoy} alCerrar={() => { cerrar(); setSueltoId(null); }} />
      <HojaInferior abierto={sinAcuerdo !== null} alCerrar={cerrar} titulo={`¿Cómo le pagas a ${sinAcuerdo?.colaboradorNombre ?? ''}?`}>
        {sinAcuerdo ? <FormularioDeAcuerdo key={sinAcuerdo.colaboradorId} colaboradorId={sinAcuerdo.colaboradorId} alGuardar={cerrar} alCancelar={cerrar} /> : null}
      </HojaInferior>
      <HojaDePagoHecho pago={de('ver')?.pago ?? null} puedeAnular={puedeAnular} alCerrar={cerrar} alCorregir={(anulado) => { cerrar(); alCorregir(anulado); }} />
      <HojaDePagoSuelto abierto={nuevoSuelto} hoy={datos.hoy} personas={datos.filas.map((f) => ({ id: f.colaboradorId, nombre: f.colaboradorNombre }))} alCerrar={() => setNuevoSuelto(false)} />
      <ResultadoDeVarios resultado={varios.resultado} alCerrar={varios.cerrarResultado} />
      <PasoAdelantosAnteriores abierto={anteriores} alCerrar={() => setAnteriores(false)} />
    </div>
  );
}

function Pagar(props: Omit<PropsDePagar, 'datos'>) {
  const consulta = useQuery({ queryKey: [...CLAVE_PERSONAL, 'pagos', 'periodo'], queryFn: async () => datosOError(await verPagosDelPeriodo()) });
  if (consulta.isPending) return <Cargando etiqueta="Cargando pagos" />;
  if (consulta.isError) return <EstadoVacio titulo="No pudimos cargar los pagos" descripcion={consulta.error.message} icono="cobro" accion={<Boton onClick={() => void consulta.refetch()}>Reintentar</Boton>} />;
  return <APagar datos={consulta.data} {...props} />;
}

/** Pagos al personal: a quién toca pagar, el historial y el resumen del mes. Solo dueño y administradores. */
export function PantallaPagos() {
  const { pagos, anular } = usePermisosDePersonal();
  const [params, setParams] = useSearchParams();
  const [corrigiendo, setCorrigiendo] = useState<{ porHacer: PagoPorHacer; hoy: string } | null>(null);
  const vista = vistaDe(params.get('ver'));
  if (!pagos) {
    return <EstadoVacio titulo="Los pagos los ve solo la administración" descripcion="Lo que gana cada persona y sus pagos solo los ven el dueño y los administradores de la empresa." icono="aviso" />;
  }
  const corregir = (anulado: PagoAlPersonalDto) => {
    const hoy = diaEnZona(new Date());
    setCorrigiendo({ porHacer: porHacerDePago(anulado, hoy), hoy });
  };
  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina titulo="Pagos" />
      <ChipsDeFiltro etiqueta="Ver" valor={vista} opciones={VISTAS} alCambiar={(v) => setParams(v === 'pagar' ? {} : { ver: v }, { replace: true })} />
      {vista === 'pagar' ? <Pagar puedeAnular={anular} alCorregir={corregir} /> : vista === 'historial' ? <HistorialDePagos puedeAnular={anular} alCorregir={corregir} /> : <ResumenDePagos />}
      <HojaDePago porHacer={corrigiendo?.porHacer ?? null} hoy={corrigiendo?.hoy ?? ''} alCerrar={() => setCorrigiendo(null)} />
    </div>
  );
}
