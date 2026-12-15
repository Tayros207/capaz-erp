import { BloqueDeDatos, LineaDeFirma, TablaImprimible } from '../../shared/impresion/hoja-imprimible.tsx';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { TEXTO_DE_CONFORMIDAD, filasDeGuia, paresDeDestinatario, paresDeTraslado, type GuiaParaImprimir } from './guias.ts';

const COLUMNAS_GUIA = [
  { clave: 'n', titulo: 'N.º', ancho: '10mm' },
  { clave: 'pedido', titulo: 'Pedido', ancho: '38mm' },
  { clave: 'descripcion', titulo: 'Descripción' },
  { clave: 'cantidad', titulo: 'Cantidad', alineacion: 'derecha', ancho: '30mm' },
] as const;

/** Contenido de la hoja de la guía: igual para la vista previa y para la guía guardada. */
export function CuerpoDeGuia({ guia }: { guia: GuiaParaImprimir }) {
  const t = guia.traslado;
  const destinatario = paresDeDestinatario(guia);
  // Paquetes y observaciones solo salen si se escribieron: una fila de rayas no dice nada y ocupa lugar.
  const extras = [{ etiqueta: 'Paquetes', valor: t.bultos }, { etiqueta: 'Observaciones', valor: t.observaciones }].filter((p) => p.valor.trim() !== '');
  return (
    <>
      <BloqueDeDatos titulo="Destinatario" pares={destinatario} columnas={destinatario.length > 4 ? 3 : 2} />
      <BloqueDeDatos titulo="Traslado" pares={paresDeTraslado(t)} />
      <TablaImprimible etiqueta="Bienes trasladados" columnas={[...COLUMNAS_GUIA]} filas={filasDeGuia(guia.lineas)} />
      {extras.length > 0 ? <BloqueDeDatos columnas={1} pares={extras} /> : null}
      {guia.anulacion ? (
        <BloqueDeDatos titulo="Anulación" columnas={1} pares={[{ etiqueta: 'Anulada el', valor: formatearFechaHora(guia.anulacion.en) }, { etiqueta: 'Motivo', valor: guia.anulacion.motivo }]} />
      ) : null}
      <section className="evitar-corte flex flex-col gap-1" aria-label="Conformidad de la entrega">
        <p className="text-[9pt]">{TEXTO_DE_CONFORMIDAD}</p>
        <div className="flex flex-wrap justify-between gap-x-8">
          <LineaDeFirma etiqueta="Entregado por" detalle="Nombre y firma" />
          <LineaDeFirma etiqueta="Recibido conforme" detalle="Nombre, DNI, fecha y hora" />
        </div>
      </section>
    </>
  );
}
