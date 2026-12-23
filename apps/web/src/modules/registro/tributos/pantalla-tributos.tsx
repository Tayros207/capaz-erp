import { useIsFetching, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Centimos, TributosAnalizadosDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { formatearHora } from '../../../shared/formato/fechas.ts';
import { accesoA } from '../../../shared/sesion/acceso.ts';
import { puede } from '../../../shared/sesion/sesion.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { useRetardo } from '../../../shared/ui/use-retardo.ts';
import { CLAVE_REGISTRO } from '../claves.ts';
import { mesDeHoy, mesValido } from '../comprobantes/logica.ts';
import { AvisoDelMesAnterior, CuantoTocaPagar } from './cuanto-toca-pagar.tsx';
import { EscenariosDelMes } from './escenarios-del-mes.tsx';
import { FichaDelAnio } from './ficha-del-anio.tsx';
import { GraficosDeTributos } from './graficos-de-tributos.tsx';
import { LecturasDelMes } from './lecturas-del-mes.tsx';
import { PorRevisar } from './por-revisar.tsx';
import { SimuladorDeTributos } from './simulador-de-tributos.tsx';

// «Tributos»: cuánto toca pagar, con qué escenarios, cómo se compara con otros meses y qué hacer. Todo lo calcula el servidor; aquí
// no se declara ni se paga nada.

const CLAVE_TRIBUTOS = [...CLAVE_REGISTRO, 'tributos'] as const;

/** El análisis ya calculado, de lo que responde la pregunta a lo que la explica. */
export function AnalisisDelMes({ a, saldoAFavorCentimos }: { a: TributosAnalizadosDto; saldoAFavorCentimos: number }) {
  return (
    <>
      <AvisoDelMesAnterior a={a} />
      <CuantoTocaPagar a={a} />
      <EscenariosDelMes escenarios={a.escenarios} />
      <LecturasDelMes lecturas={a.lecturas} mes={a.mes} />
      <GraficosDeTributos a={a} />
      {a.estimacion.regimen === 'nrus' ? null : <SimuladorDeTributos mes={a.mes} saldoAFavorCentimos={saldoAFavorCentimos} escenarios={a.escenarios} principal={a.principal} />}
      <PorRevisar t={a.estimacion} />
    </>
  );
}

function ElMes({ mes }: { mes: string }) {
  // El saldo a favor es lo único que Capaz no sabe: vale para este mes y no se guarda.
  const [saldo, setSaldo] = useState<Centimos | null>(null);
  const saldoAFavorCentimos = useRetardo(saldo ?? 0);
  const q = useQuery({
    queryKey: [...CLAVE_TRIBUTOS, 'analisis', mes, saldoAFavorCentimos],
    queryFn: async () => datosOError(await llamar('tributos_analizar', { mes, saldoAFavorCentimos, conDias: true })),
    placeholderData: (anterior) => anterior,
  });
  if (q.isPending) return <div aria-busy="true" aria-label="Analizando el mes" className="flex flex-col gap-4"><Esqueleto className="h-64" /><Esqueleto className="h-48" /><Esqueleto className="h-64" /></div>;
  if (q.isError) return <EstadoVacio titulo="No pudimos analizar el mes" descripcion={q.error.message} icono="caja" accion={<Boton onClick={() => void q.refetch()}>Reintentar</Boton>} />;
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-3">
        {q.data.estimacion.regimen === 'nrus' ? null : <div className="w-full max-w-xs"><CampoMonto etiqueta="Saldo a favor de IGV del mes anterior" valor={saldo} ayuda="Lo que dice tu declaración anterior. Vacío si no tenías." alCambiar={setSaldo} /></div>}
        <p role="status" className="text-sm text-texto-suave">{q.isFetching ? 'Calculando…' : `Calculado a las ${formatearHora(q.dataUpdatedAt)}`}</p>
      </div>
      <AnalisisDelMes a={q.data} saldoAFavorCentimos={saldoAFavorCentimos} />
    </>
  );
}

function ElAnio({ anio }: { anio: number }) {
  const acumulado = useQuery({ queryKey: [...CLAVE_TRIBUTOS, 'anio', anio], queryFn: async () => datosOError(await llamar('tributos_acumulado', { anio })) });
  const boletas = useQuery({ queryKey: [...CLAVE_TRIBUTOS, 'boletas', anio], queryFn: async () => datosOError(await llamar('boletas_de_compra_resumen', { anio })) });
  if (acumulado.isPending) return <div aria-busy="true" aria-label="Sumando el año"><Esqueleto className="h-40" /></div>;
  if (acumulado.isError) return <p role="alert" className="text-sm text-peligro">No pudimos sumar el año: {acumulado.error.message}</p>;
  return <FichaDelAnio a={acumulado.data} boletas={boletas.data ?? null} />;
}

/** Rehace todo el análisis con lo último que se anotó, aquí o en otra pantalla. */
function BotonDeAnalizar() {
  const consultas = useQueryClient();
  const calculando = useIsFetching({ queryKey: [...CLAVE_TRIBUTOS, 'analisis'] }) > 0;
  return <Boton variante="primario" tamano="grande" cargando={calculando} onClick={() => void consultas.invalidateQueries({ queryKey: CLAVE_TRIBUTOS })}>¿Cuánto me toca pagar?</Boton>;
}

export function PantallaTributos() {
  const yo = useYo();
  const [parametros, setParametros] = useSearchParams();
  const pedido = parametros.get('mes') ?? '';
  const mes = mesValido(pedido) ? pedido : mesDeHoy();
  if (!yo || !accesoA(yo, 'registro') || !puede(yo, 'registro:reportes')) return <EstadoVacio titulo="No tienes acceso a los tributos" descripcion="Pide a quien administra tu empresa el permiso para ver los reportes de Finanzas." icono="aviso" />;
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <EncabezadoDePagina titulo="Tributos" accionPrincipal={<BotonDeAnalizar />} />
      <div className="max-w-xs"><Campo etiqueta="Mes que declaras" type="month" value={mes} onChange={(e) => setParametros(mesValido(e.target.value) ? { mes: e.target.value } : {}, { replace: true })} /></div>
      <ElMes key={mes} mes={mes} />
      <ElAnio anio={Number(mes.slice(0, 4))} />
      <p className="text-sm text-texto-suave">Se calcula con lo que anotas en <Link to="/comprobantes" className="font-medium text-accion underline">Comprobantes</Link> y con tus pedidos. Capaz no declara ni paga nada a SUNAT. El régimen y las tasas se cambian en <Link to="/m/registro/ajustes" className="font-medium text-accion underline">Ajustes</Link>.</p>
    </div>
  );
}
