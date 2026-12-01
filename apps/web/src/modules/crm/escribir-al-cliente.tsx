import { MessageCircle } from 'lucide-react';
import { enlaceDeWhatsapp, type OportunidadDto } from '@capaz/shared';
import { verCliente } from '../../core/clientes/api.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { mensajeDeSeguimiento } from './que-sigue.ts';

/** Abre WhatsApp con el mensaje de seguimiento escrito; nada se envía solo. */
export function EscribirAlCliente({ o, corto = false }: { o: OportunidadDto; corto?: boolean }) {
  const abrir = async () => {
    const r = await verCliente(o.clienteId);
    const enlace = r.ok && 'datos' in r ? enlaceDeWhatsapp(r.datos.telefono, mensajeDeSeguimiento(o)) : null;
    if (!enlace) return notificar('El cliente no tiene un teléfono válido: agrégalo en su ficha.', 'error');
    window.open(enlace, '_blank', 'noopener,noreferrer');
  };
  return (
    <Boton aria-label={`Escribir a ${o.clienteNombre} por WhatsApp`} onClick={() => void abrir()}>
      <MessageCircle aria-hidden className="size-4" />
      {corto ? 'Escribir' : 'Escribir por WhatsApp'}
    </Boton>
  );
}
