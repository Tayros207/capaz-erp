import { useState } from 'react';
import { formatearSoles, type TributosAnalizadosDto } from '@capaz/shared';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { GraficoApilado } from '../../../shared/ui/grafico-apilado.tsx';
import { GraficoDeAvance } from '../../../shared/ui/grafico-de-avance.tsx';
import { solesDeEje } from '../../../shared/ui/logica-grafico-apilado.ts';
import { impuestosPorMes, mesLargo, puntosDelMes, VENTAS, ventasContraCompras, vistaInicial, type VistaDeImpuestos } from './logica-de-analisis.ts';

const VISTAS: ReadonlyArray<{ valor: VistaDeImpuestos; texto: string }> = [{ valor: 'anotado', texto: 'Con lo anotado' }, { valor: 'facturandoTodo', texto: 'Si facturas todo (Proyección)' }];

function Nota({ children }: { children: string }) {
  return <p className="text-sm break-words text-texto-suave">{children}</p>;
}

/** Un gráfico que todavía no tiene qué contar dice qué hace falta para verlo. */
function SinGrafico({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-control border border-dashed border-borde-fuerte bg-superficie p-4">
      <h3 className="font-titulo font-semibold text-texto">{titulo}</h3>
      <Nota>{texto}</Nota>
    </div>
  );
}

function Acumulado({ a }: { a: TributosAnalizadosDto }) {
  const titulo = `Lo vendido en ${mesLargo(a.mes)}, día a día`;
  if (!a.dias.some((d) => (d.vendidoCentimos ?? 0) !== 0)) return <SinGrafico titulo={titulo} texto="Todavía no hay ventas ni pedidos este mes. Con la primera venta aparece la línea, y con unos días más, hasta dónde llegarías." />;
  const cierre = a.escenarios.find((x) => x.clave === 'proyeccion');
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <GraficoDeAvance etiqueta={titulo} nombres={{ real: 'Vendido', proyectado: 'Proyección' }} color={VENTAS} puntos={puntosDelMes(a)} formato={formatearSoles} formatoDeEje={solesDeEje} />
      <Nota>{`En soles, sin IGV, con y sin comprobante.${cierre?.cifra ? ' La línea cortada es una proyección.' : cierre?.motivo ? ` Sin proyección: ${cierre.motivo}` : ''}`}</Nota>
    </div>
  );
}

function VentasYCompras({ a }: { a: TributosAnalizadosDto }) {
  const titulo = 'Ventas contra compras por mes';
  if (a.meses.length === 0) return <SinGrafico titulo={titulo} texto="No hay ventas ni compras anotadas en los últimos doce meses. Anótalas en Comprobantes y aquí verás cómo van." />;
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <GraficoApilado etiqueta={titulo} {...ventasContraCompras(a.meses)} formato={formatearSoles} formatoDeEje={solesDeEje} />
      <Nota>{`En soles, sin IGV. La parte hueca son pedidos sin comprobante: no se declaran hasta facturarlos.${a.meses.length === 1 ? ' Es tu primer mes con datos: desde el próximo podrás comparar.' : ''}`}</Nota>
    </div>
  );
}

function IgvYRenta({ a }: { a: TributosAnalizadosDto }) {
  const [vista, setVista] = useState(() => vistaInicial(a.meses));
  const titulo = 'IGV y renta por mes';
  if (a.estimacion.regimen === 'nrus') return <SinGrafico titulo={titulo} texto="El Nuevo RUS paga una cuota fija al mes: no hay IGV ni renta que comparar." />;
  if (a.meses.every((m) => m.anotado === null && m.facturandoTodo === null)) return <SinGrafico titulo={titulo} texto="Ningún mes tiene las ventas anotadas todavía. Cuando un mes esté completo, aquí verás cuánto salió de cada uno." />;
  const g = impuestosPorMes(a.meses, vista);
  const faltan = g.sinCifra.length > 0 ? ` Sin cifra por falta de ventas: ${g.sinCifra.join(', ')}.` : '';
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <GraficoApilado etiqueta={vista === 'anotado' ? `${titulo} (Estimado)` : `${titulo} (Proyección)`} series={g.series} categorias={g.categorias} formato={formatearSoles} formatoDeEje={solesDeEje} />
      <Nota>{`En soles, con la tasa de renta de hoy y sin contar saldos a favor de otros meses.${faltan}`}</Nota>
      <ChipsDeFiltro etiqueta="Qué contar" valor={vista} opciones={VISTAS} alCambiar={setVista} envolver />
    </div>
  );
}

export function GraficosDeTributos({ a }: { a: TributosAnalizadosDto }) {
  return (
    <section aria-labelledby="tributos-graficos" className="flex flex-col gap-3">
      <h2 id="tributos-graficos" className="font-titulo text-lg font-semibold text-texto">Cómo vas</h2>
      <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
        <div className="min-w-0 lg:col-span-2"><Acumulado a={a} /></div>
        <VentasYCompras a={a} />
        <IgvYRenta a={a} />
      </div>
    </section>
  );
}
