import { useState } from 'react';
import { centimosSchema, type Centimos } from '@capaz/shared';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import type { Opcion } from '../../../shared/ui/selector-de-registro.tsx';
import { unir } from '../../../shared/ui/unir.ts';
import { diaEnZona, ETIQUETA_DE_MEDIO, type MedioDePago } from '../logica.ts';
import { useCuentas } from '../use-registro.ts';
import { CamposDeFiado } from './campos-de-fiado.tsx';
import { ClienteDeLaVenta } from './cliente-de-la-venta.tsx';
import { MEDIOS, venceSegun, type Plazo } from './fiado.ts';
import { cuentaDelCarrito, montosSugeridos, vueltoDe, type Linea } from './logica.ts';
import { anotarVenta, type Pago, type Venta } from './registrar-venta.ts';

type Forma = MedioDePago | 'fiado';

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

/** Lo que la persona va eligiendo al cobrar. */
function useFormaDePago() {
  const [forma, setForma] = useState<Forma>('efectivo');
  const [recibido, setRecibido] = useState<Centimos | null>(null);
  const [aCuenta, setACuenta] = useState<Centimos | null>(null);
  const [medioDeLoQueDeja, setMedioDeLoQueDeja] = useState<MedioDePago>('efectivo');
  const [plazo, setPlazo] = useState<Plazo>('7');
  const [cliente, setCliente] = useState<Opcion | null>(null);
  const [cuentaId, setCuentaId] = useState('');
  return { forma, setForma, recibido, setRecibido, aCuenta, setACuenta, medioDeLoQueDeja, setMedioDeLoQueDeja, plazo, setPlazo, cliente, setCliente, cuentaId, setCuentaId };
}
type Forms = ReturnType<typeof useFormaDePago>;

function pagoDe(f: Forms, cuentaId: string | undefined): Pago | null {
  if (f.forma !== 'fiado') return { fiado: false, medio: f.forma, cuentaId, cliente: f.cliente, recibidoCentimos: f.forma === 'efectivo' ? f.recibido : null };
  if (!f.cliente) return null;
  return { fiado: true, medio: f.medioDeLoQueDeja, cuentaId, cliente: f.cliente, aCuentaCentimos: f.aCuenta ?? 0, venceEn: venceSegun(f.plazo, diaEnZona(new Date())) };
}

/** Por qué todavía no se puede cobrar; `undefined` si ya se puede. */
function queFalta(f: Forms, carrito: readonly Linea[], totalCentimos: number): string | undefined {
  if (carrito.some((l) => !l.descripcion.trim() || l.precioUnitarioMilesimas <= 0)) return 'Falta escribir qué es o su precio en una línea.';
  if (f.forma === 'fiado' && !f.cliente) return 'Elige quién queda debiendo.';
  if (f.forma === 'fiado' && (f.aCuenta ?? 0) >= totalCentimos) return 'Lo que deja a cuenta debe ser menor que el total.';
  if (f.forma === 'efectivo' && f.recibido !== null && f.recibido < totalCentimos) return 'Con eso todavía no alcanza.';
  return undefined;
}

function ComoPaga({ f, totalCentimos }: { f: Forms; totalCentimos: number }) {
  const opciones = [...MEDIOS.map((m) => ({ valor: m as Forma, texto: ETIQUETA_DE_MEDIO[m] })), { valor: 'fiado' as Forma, texto: 'Fiado' }];
  return (
    <>
      <ChipsDeFiltro envolver etiqueta="¿Cómo paga?" valor={f.forma} alCambiar={f.setForma} opciones={opciones} />
      {f.forma === 'efectivo' && totalCentimos > 0 ? <Efectivo totalCentimos={totalCentimos} recibido={f.recibido} alRecibir={f.setRecibido} /> : null}
      {f.forma === 'fiado' ? <CamposDeFiado totalCentimos={totalCentimos} aCuenta={f.aCuenta} alDejar={f.setACuenta} medio={f.medioDeLoQueDeja} alElegirMedio={f.setMedioDeLoQueDeja} plazo={f.plazo} alElegirPlazo={f.setPlazo} /> : null}
    </>
  );
}

/** Cómo paga (o si queda debiendo), cuánto es el vuelto y el botón de cobrar. */
export function Cobro({ carrito, alCobrar, alEnviar }: { carrito: readonly Linea[]; alCobrar: (v: Venta) => void; alEnviar: (enviando: boolean) => void }) {
  const cuentas = (useCuentas().data?.items ?? []).filter((c) => c.archivadoEn === null);
  const f = useFormaDePago();
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string>();
  const { totalCentimos } = cuentaDelCarrito(carrito);
  const cuenta = f.cuentaId || (cuentas.find((c) => c.esPrincipal) ?? cuentas[0])?.id;
  const falta = queFalta(f, carrito, totalCentimos);
  const fiado = f.forma === 'fiado';
  const entraDinero = !fiado || Boolean(f.aCuenta);

  async function cobrar() {
    const pago = pagoDe(f, cuenta);
    if (!pago) return;
    setEnviando(true);
    alEnviar(true);
    setError(undefined);
    const r = await anotarVenta(carrito, pago);
    setEnviando(false);
    alEnviar(false);
    if ('error' in r) return setError(r.error);
    alCobrar(r.venta);
  }

  return (
    <div className="flex flex-col gap-3 border-t border-borde pt-3">
      <p className="flex items-baseline justify-between gap-2"><span className="text-texto-suave">Total</span><span className="font-titulo text-4xl font-semibold tabular-nums">{formatearSoles(totalCentimos)}</span></p>
      <ComoPaga f={f} totalCentimos={totalCentimos} />
      {entraDinero && cuentas.length > 1 ? (
        <CampoSelect etiqueta="Entra a" value={cuenta ?? ''} onChange={(e) => f.setCuentaId(e.target.value)}>
          {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
        </CampoSelect>
      ) : null}
      <ClienteDeLaVenta etiqueta={fiado ? '¿Quién queda debiendo?' : 'Cliente (opcional)'} valor={f.cliente} alCambiar={f.setCliente} />
      {falta ? <p className="text-sm text-aviso">{falta}</p> : null}
      {error ? <p role="alert" className="text-sm font-medium text-peligro">{error}</p> : null}
      <Boton variante="primario" tamano="grande" cargando={enviando} disabled={totalCentimos <= 0 || falta !== undefined} onClick={() => void cobrar()}>
        {fiado ? `Anotar fiado ${formatearSoles(Math.max(0, totalCentimos - (f.aCuenta ?? 0)))}` : `Cobrar ${formatearSoles(totalCentimos)}`}
      </Boton>
    </div>
  );
}
