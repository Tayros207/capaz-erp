import { ORIGEN_FACTURA_DE_PROVEEDOR } from '@capaz/shared';
import { Campo } from '../../../shared/ui/campo.tsx';
import { nombreDelMes } from '../logica-cobertura.ts';
import type { ErroresDeComprobante, FormularioDeComprobante } from './formulario-comprobante.ts';

// Lo que la hoja «Anotar comprobante» dice de dónde viene y en qué mes se declara. Se separa para que la hoja no crezca.

/** «noviembre de 2026», de un `AAAA-MM`. */
const mesConAnio = (mes: string): string => `${nombreDelMes(mes)} de ${mes.slice(0, 4)}`;

/** De dónde sale el comprobante: un pedido o una factura de Compras. */
export function TextoDeOrigen({ form }: { form: FormularioDeComprobante }) {
  if (!form.origen) return null;
  const texto = form.origen.tipo === ORIGEN_FACTURA_DE_PROVEEDOR
    ? `De la factura ${form.origen.codigo} registrada en Compras. Al anotarla aquí cuenta una sola vez, en el mes que elijas.`
    : `Del pedido ${form.origen.codigo}. Copia la serie, el número y los importes tal como salen en el comprobante que emitiste.`;
  return <p className="text-sm text-texto-suave">{texto}</p>;
}

type CampoProps = { form: FormularioDeComprobante; error: ErroresDeComprobante['periodo']; mesesParaUsarCredito: number; alCambiar: (periodo: string) => void };

/** El mes en que se declara una compra: el de la emisión o uno posterior si llegó tarde. */
export function CampoDeMesDeDeclaracion({ form, error, mesesParaUsarCredito, alCambiar }: CampoProps) {
  if (form.sentido !== 'compra') return null;
  const emision = form.fecha.slice(0, 7);
  const cambiaDeMes = form.periodo !== '' && form.periodo > emision;
  const delPasado = form.origen?.tipo === ORIGEN_FACTURA_DE_PROVEEDOR && cambiaDeMes;
  return (
    <div className="flex flex-col gap-2">
      <div className="sm:max-w-xs">
        <Campo
          etiqueta="Mes en que se declara" type="month" value={form.periodo || emision} error={error}
          ayuda={`El de la emisión o uno posterior si llegó tarde: hasta ${mesesParaUsarCredito} ${mesesParaUsarCredito === 1 ? 'mes' : 'meses'} después.`}
          onChange={(e) => alCambiar(e.target.value === emision ? '' : e.target.value)}
        />
      </div>
      {delPasado ? <p role="status" className="rounded-control border border-aviso/25 bg-aviso/10 p-2 text-sm text-aviso">Si ya declaraste {mesConAnio(emision)} con esta factura, cambiarla de mes no corrige lo que presentaste: consúltalo con tu contador.</p> : null}
    </div>
  );
}
