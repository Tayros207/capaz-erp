import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { centimosSchema } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { accesoA } from '../../../shared/sesion/acceso.ts';
import { puede } from '../../../shared/sesion/sesion.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { CLAVE_REGISTRO } from '../claves.ts';
import { mesDeHoy, mesValido } from '../comprobantes/logica.ts';
import { diaEnZona } from '../logica.ts';
import { FichaDelAnio } from './ficha-del-anio.tsx';
import { FichaDelMes } from './ficha-del-mes.tsx';

// «Tributos»: cuánto va de IGV y de renta en el mes, hasta cuándo se declara y cuánto se lleva de los topes del año. Todo es
// una estimación que calcula el servidor; aquí no se declara ni se paga nada.

function ElMes({ mes }: { mes: string }) {
  // El saldo a favor es lo único que Capaz no sabe: vale para este mes y no se guarda.
  const [saldoAFavorCentimos, setSaldo] = useState(0);
  const [hoy] = useState(() => diaEnZona(new Date()));
  const q = useQuery({
    queryKey: [...CLAVE_REGISTRO, 'tributos', 'mes', mes, saldoAFavorCentimos],
    queryFn: async () => datosOError(await llamar('tributos_estimar', { mes, saldoAFavorCentimos })),
    placeholderData: (anterior) => anterior,
  });
  if (q.isPending) return <div aria-busy="true" aria-label="Calculando el mes" className="grid gap-4 lg:grid-cols-2"><Esqueleto className="h-64" /><Esqueleto className="h-64" /></div>;
  if (q.isError) return <EstadoVacio titulo="No pudimos estimar el mes" descripcion={q.error.message} icono="caja" accion={<Boton onClick={() => void q.refetch()}>Reintentar</Boton>} />;
  const saldo = q.data.regimen === 'nrus' ? null : (
    <div className="max-w-xs">
      <CampoMonto etiqueta="Saldo a favor de IGV del mes anterior" valor={saldoAFavorCentimos === 0 ? null : centimosSchema.parse(saldoAFavorCentimos)} ayuda="Lo que dice tu declaración anterior. Vacío si no tenías." alCambiar={(v) => setSaldo(v ?? 0)} />
    </div>
  );
  return <FichaDelMes t={q.data} hoy={hoy} saldo={saldo} />;
}

function ElAnio({ anio }: { anio: number }) {
  const acumulado = useQuery({ queryKey: [...CLAVE_REGISTRO, 'tributos', 'anio', anio], queryFn: async () => datosOError(await llamar('tributos_acumulado', { anio })) });
  const boletas = useQuery({ queryKey: [...CLAVE_REGISTRO, 'tributos', 'boletas', anio], queryFn: async () => datosOError(await llamar('boletas_de_compra_resumen', { anio })) });
  if (acumulado.isPending) return <div aria-busy="true" aria-label="Sumando el año"><Esqueleto className="h-40" /></div>;
  if (acumulado.isError) return <p role="alert" className="text-sm text-peligro">No pudimos sumar el año: {acumulado.error.message}</p>;
  return <FichaDelAnio a={acumulado.data} boletas={boletas.data ?? null} />;
}

export function PantallaTributos() {
  const yo = useYo();
  const [parametros, setParametros] = useSearchParams();
  const pedido = parametros.get('mes') ?? '';
  const mes = mesValido(pedido) ? pedido : mesDeHoy();
  if (!yo || !accesoA(yo, 'registro') || !puede(yo, 'registro:reportes')) return <EstadoVacio titulo="No tienes acceso a los tributos" descripcion="Pide a quien administra tu empresa el permiso para ver los reportes de Finanzas." icono="aviso" />;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4">
      <EncabezadoDePagina titulo="Tributos" />
      <p className="text-sm text-texto-suave">Se calcula con lo que anotas en <Link to="/comprobantes" className="font-medium text-accion underline">Comprobantes</Link>. Capaz no declara ni paga nada a SUNAT. El régimen y las tasas se cambian en <Link to="/m/registro/ajustes" className="font-medium text-accion underline">Ajustes</Link>.</p>
      <div className="max-w-xs"><Campo etiqueta="Mes que declaras" type="month" value={mes} onChange={(e) => setParametros(mesValido(e.target.value) ? { mes: e.target.value } : {}, { replace: true })} /></div>
      <ElMes key={mes} mes={mes} />
      <ElAnio anio={Number(mes.slice(0, 4))} />
    </div>
  );
}
