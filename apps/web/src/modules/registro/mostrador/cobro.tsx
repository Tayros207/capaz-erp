import { useState } from 'react';
import { centimosSchema, type Centimos } from '@capaz/shared';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { SelectorDeRegistro, type Opcion } from '../../../shared/ui/selector-de-registro.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { buscarContactos, registrarMovimiento } from '../api.ts';
import { ETIQUETA_DE_MEDIO, type MedioDePago } from '../logica.ts';
import { useCuentas } from '../use-registro.ts';
import { argumentosDeVenta, cuentaDelCarrito, montosSugeridos, vueltoDe, type Linea } from './logica.ts';

export type Venta = { codigo: string; fecha: string; totalCentimos: number; recibidoCentimos: number | null; medio: MedioDePago; cliente: string | null; lineas: ReturnType<typeof cuentaDelCarrito>['lineas'] };

const MEDIOS: MedioDePago[] = ['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia'];

type PropsDeVuelto = { totalCentimos: number; recibido: Centimos | null; alRecibir: (v: Centimos | null) => void };

function Efectivo({ totalCentimos, recibido, alRecibir }: PropsDeVuelto) {
  const vuelto = recibido === null ? null : vueltoDe(totalCentimos, recibido);
  return (
    <div className="flex flex-col gap-2">
      <CampoMonto etiqueta="¿Con cuánto paga?" valor={recibido} alCambiar={alRecibir} ayuda="Si paga exacto, puedes dejarlo vacío." />
      <div role="group" aria-label="Billetes" className="flex flex-wrap gap-2">
        {montosSugeridos(totalCentimos).map((m) => (
          <button key={m} type="button" onClick={() => alRecibir(centimosSchema.parse(m))} className="min-h-10 cursor-pointer rounded-full border border-borde bg-superficie px-3 text-sm font-medium tabular-nums hover:border-accion">
            {m === totalCentimos ? 'Exacto' : formatearSoles(m)}
          </button>
        ))}
      </div>
      {vuelto === null ? null : (
        <p role="status" className={unir('rounded-control px-3 py-2 font-titulo text-2xl font-semibold tabular-nums', vuelto < 0 ? 'bg-aviso/10 text-aviso' : 'bg-exito/10 text-exito')}>
          {vuelto < 0 ? `Falta ${formatearSoles(-vuelto)}` : `Vuelto ${formatearSoles(vuelto)}`}
        </p>
      )}
    </div>
  );
}

/** Cómo paga, cuánto es el vuelto y el botón de cobrar. */
export function Cobro({ carrito, alCobrar }: { carrito: readonly Linea[]; alCobrar: (v: Venta) => void }) {
  const cuentas = (useCuentas().data?.items ?? []).filter((c) => c.archivadoEn === null);
  const [medio, setMedio] = useState<MedioDePago>('efectivo');
  const [recibido, setRecibido] = useState<Centimos | null>(null);
  const [cliente, setCliente] = useState<Opcion | null>(null);
  const [cuentaId, setCuentaId] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string>();
  const { lineas, totalCentimos } = cuentaDelCarrito(carrito);
  const cuenta = cuentaId || (cuentas.find((c) => c.esPrincipal) ?? cuentas[0])?.id;
  const incompleta = carrito.some((l) => !l.descripcion.trim() || l.precioUnitarioMilesimas <= 0);
  const falta = medio === 'efectivo' && recibido !== null && recibido < totalCentimos;

  async function cobrar() {
    setEnviando(true);
    setError(undefined);
    const r = await registrarMovimiento(argumentosDeVenta(carrito, medio, cuenta, cliente?.id));
    setEnviando(false);
    if ('error' in r) return setError(r.error.mensaje);
    if (!r.ok || !('datos' in r)) return setError('No se pudo registrar la venta.');
    alCobrar({ codigo: r.datos.codigo, fecha: r.datos.fecha, totalCentimos, recibidoCentimos: medio === 'efectivo' ? recibido : null, medio, cliente: cliente?.nombre ?? null, lineas });
  }

  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-3">
      <p className="flex items-baseline justify-between gap-2"><span className="text-texto-suave">Total</span><span className="font-titulo text-4xl font-semibold tabular-nums">{formatearSoles(totalCentimos)}</span></p>
      <ChipsDeFiltro etiqueta="Paga con" valor={medio} alCambiar={setMedio} opciones={MEDIOS.map((m) => ({ valor: m, texto: ETIQUETA_DE_MEDIO[m] }))} />
      {medio === 'efectivo' && totalCentimos > 0 ? <Efectivo totalCentimos={totalCentimos} recibido={recibido} alRecibir={setRecibido} /> : null}
      {cuentas.length > 1 ? (
        <CampoSelect etiqueta="Entra a" value={cuenta ?? ''} onChange={(e) => setCuentaId(e.target.value)}>
          {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </CampoSelect>
      ) : null}
      <SelectorDeRegistro etiqueta="Cliente (opcional)" valor={cliente} alCambiar={setCliente} buscar={buscarContactos} textoSinResultados="Ningún cliente se parece a eso" />
      {incompleta ? <p className="text-sm text-aviso">Falta escribir qué es o su precio en una línea.</p> : null}
      {error ? <p role="alert" className="text-sm font-medium text-peligro">{error}</p> : null}
      <Boton variante="primario" tamano="grande" cargando={enviando} disabled={totalCentimos <= 0 || incompleta || falta} onClick={() => void cobrar()}>Cobrar {formatearSoles(totalCentimos)}</Boton>
    </div>
  );
}
