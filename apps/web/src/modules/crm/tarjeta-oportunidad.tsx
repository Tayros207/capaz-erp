import { useState } from 'react';
import { Link } from 'react-router';
import type { EtapaDto, OportunidadDto } from '@capaz/shared';
import { MenuDeAcciones, type AccionDeMenu } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { ganarOportunidad, moverOportunidad } from './api.ts';
import { useEscribir } from './acciones.ts';
import { EscribirAlCliente } from './escribir-al-cliente.tsx';
import { destinosDeMovimiento, textoDeMonto } from './logica.ts';
import { DIAS_PARA_ENFRIARSE, diasSinMoverse } from './que-sigue.ts';

type Props = { o: OportunidadDto; etapas: readonly EtapaDto[]; editar: boolean; alPerder: (o: OportunidadDto) => void };

function Estado({ o }: { o: OportunidadDto }) {
  const [ahora] = useState(() => new Date());
  if (o.actividadesPendientes > 0) return <Insignia tono="info">{o.actividadesPendientes === 1 ? '1 por hacer' : `${o.actividadesPendientes} por hacer`}</Insignia>;
  const d = diasSinMoverse(o.ultimaActividadEn, ahora);
  return d >= DIAS_PARA_ENFRIARSE ? <Insignia tono="peligro">{`${d} días sin tocarla`}</Insignia> : <Insignia tono="aviso">Falta anotar qué sigue</Insignia>;
}

/** Tarjeta del tablero: quién, cuánto, qué, si alguien tiene que hacer algo, y escribirle en un toque. */
export function TarjetaOportunidad({ o, etapas, editar, alPerder }: Props) {
  const escribir = useEscribir();
  const acciones: AccionDeMenu[] = [
    ...destinosDeMovimiento(etapas, o).map((e) => ({
      etiqueta: `Mover a «${e.nombre}»`,
      onSeleccionar: () => void escribir(moverOportunidad(o.id, e.id), `Movida a «${e.nombre}».`),
    })),
    { etiqueta: 'Ganada', onSeleccionar: () => void escribir(ganarOportunidad(o.id), '¡Venta ganada!') },
    { etiqueta: 'Perdida', onSeleccionar: () => alPerder(o), peligro: true },
  ];
  return (
    <div className="flex flex-col gap-2">
      <Link to={`/m/crm/oportunidades/${o.id}`} className="flex min-w-0 flex-col hover:underline">
        <span className="font-semibold break-words text-texto">{o.clienteNombre}</span>
        <span className="font-semibold whitespace-nowrap text-texto tabular-nums">{textoDeMonto(o.montoEstimadoCentimos)}</span>
        {/* El título suele repetir al cliente: una sola línea basta; entero, en la ficha. */}
        <span className="line-clamp-2 text-sm break-words text-texto-suave">{o.titulo}</span>
      </Link>
      <span><Estado o={o} /></span>
      <div className="flex items-center justify-between gap-2">
        <EscribirAlCliente o={o} corto />
        {editar ? <MenuDeAcciones etiqueta={`Acciones de ${o.codigo}`} acciones={acciones} /> : null}
      </div>
    </div>
  );
}
