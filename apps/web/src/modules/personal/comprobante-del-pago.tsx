import { useRef, useState } from 'react';
import type { PagoAlPersonalDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { resolverAccion } from './acciones.ts';
import { guardarComprobante, verComprobante } from './api-pagos.ts';
import { abrirPdf, prepararComprobante } from './leer-comprobante.ts';
import { ACEPTA_COMPROBANTE, TIPO_PDF, tipoDeDataUrl } from './logica-comprobante.ts';

type Visto = { nombre: string; dataUrl: string };

/** Elige la foto o el PDF, lo reduce si hace falta y lo guarda con el pago. Devuelve si quedó guardado. */
async function subir(pagoId: string, archivo: File): Promise<boolean> {
  try {
    const listo = await prepararComprobante(archivo);
    return await resolverAccion(guardarComprobante(pagoId, listo), 'Comprobante guardado con el pago.');
  } catch (e) {
    notificar(e instanceof Error ? e.message : 'No se pudo leer el archivo.', 'error');
    return false;
  }
}

/** Trae el comprobante: un PDF se abre en otra pestaña; una foto se devuelve para mostrarla aquí mismo. */
async function traer(pagoId: string): Promise<Visto | null> {
  try {
    const { archivo } = datosOError(await verComprobante(pagoId));
    if (!archivo) throw new Error('Este pago no tiene comprobante.');
    const tipo = tipoDeDataUrl(archivo.dataUrl);
    if (!tipo) throw new Error('El comprobante guardado no se puede mostrar.');
    if (tipo !== TIPO_PDF) return archivo;
    if (!abrirPdf(archivo.dataUrl)) notificar('Tu navegador bloqueó la pestaña nueva: permite las ventanas emergentes para ver el PDF.', 'aviso');
    return null;
  } catch (e) {
    notificar(e instanceof Error ? e.message : 'No se pudo abrir el comprobante.', 'error');
    return null;
  }
}

/** La prueba del pago (la captura del Yape, el voucher): adjuntarla, cambiarla y verla. Solo en pagos ya pagados. */
export function ComprobanteDelPago({ pago }: { pago: PagoAlPersonalDto }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<'subir' | 'ver' | null>(null);
  const [subido, setSubido] = useState(false);
  const [visto, setVisto] = useState<Visto | null>(null);
  const tiene = pago.tieneComprobante || subido;
  if (pago.estado === 'pendiente' || (pago.estado === 'anulado' && !tiene)) return null;

  async function alElegir(archivo: File | undefined) {
    if (!archivo) return;
    setOcupado('subir');
    if (await subir(pago.id, archivo)) {
      setSubido(true);
      setVisto(null);
    }
    setOcupado(null);
    if (entrada.current) entrada.current.value = '';
  }
  async function ver() {
    setOcupado('ver');
    setVisto(await traer(pago.id));
    setOcupado(null);
  }

  return (
    <section aria-label="Comprobante" className="flex flex-col gap-2 rounded-tarjeta border border-borde p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-texto">{tiene ? 'Este pago tiene su comprobante guardado.' : 'Guarda la captura del Yape o el voucher junto al pago.'}</span>
        <div className="flex flex-wrap gap-2">
          {tiene && !visto ? <Boton cargando={ocupado === 'ver'} disabled={ocupado !== null} onClick={() => void ver()}>Ver comprobante</Boton> : null}
          {pago.estado === 'pagado' ? <Boton cargando={ocupado === 'subir'} disabled={ocupado !== null} onClick={() => entrada.current?.click()}>{tiene ? 'Cambiar' : 'Adjuntar comprobante'}</Boton> : null}
        </div>
      </div>
      <input ref={entrada} type="file" accept={ACEPTA_COMPROBANTE} className="sr-only" tabIndex={-1} aria-label="Elegir la foto o el PDF del comprobante" onChange={(e) => void alElegir(e.target.files?.[0])} />
      {visto ? <img src={visto.dataUrl} alt={`Comprobante del pago: ${visto.nombre}`} className="max-h-96 w-full rounded-control border border-borde object-contain" /> : null}
    </section>
  );
}
