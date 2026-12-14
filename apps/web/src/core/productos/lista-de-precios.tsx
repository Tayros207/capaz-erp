import type { ReactNode } from 'react';
import type { PrecioDeProveedorDto } from '@capaz/shared';
import { Lista } from '../../shared/ui/datos/lista.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { ETIQUETA_DE_ESTADO, formatearDia, formatearEnMoneda, formatearPorUnidad, textoDePresentacion } from './logica-precios.ts';

const TONO = { vigente: 'exito', programado: 'info', anterior: 'neutro', anulado: 'peligro' } as const;

function columnas(conProducto: boolean, conEstado: boolean): Array<Columna<PrecioDeProveedorDto>> {
  const proveedor: Columna<PrecioDeProveedorDto> = { id: 'proveedor', titulo: 'Proveedor', celda: (p) => p.proveedorNombre, principal: !conProducto };
  return [
    ...(conProducto ? [{ id: 'producto', titulo: 'Producto', principal: true, celda: (p: PrecioDeProveedorDto) => p.productoNombre }] : []),
    proveedor,
    { id: 'presentacion', titulo: 'Cómo lo vende', celda: textoDePresentacion },
    {
      id: 'precio',
      titulo: 'Precio',
      alinear: 'derecha',
      celda: (p) => (
        <span className="whitespace-nowrap">
          {formatearEnMoneda(p.precioMilesimas, p.moneda)} <span className="text-sm text-texto-suave">{p.incluyeIgv ? 'con IGV' : 'sin IGV'}</span>
        </span>
      ),
    },
    { id: 'unitario', titulo: 'Por unidad', alinear: 'derecha', celda: (p) => `${formatearPorUnidad(p.porUnidadDiezmilesimas, p.moneda)} / ${p.productoUnidad}` },
    { id: 'desde', titulo: 'Desde', sinCorte: true, celda: (p) => formatearDia(p.vigenteDesde) },
    ...(conEstado ? [{ id: 'estado', titulo: 'Estado', celda: (p: PrecioDeProveedorDto) => <Insignia tono={TONO[p.estado]}>{ETIQUETA_DE_ESTADO[p.estado]}</Insignia> }] : []),
  ];
}

type Props = {
  precios: readonly PrecioDeProveedorDto[];
  conProducto: boolean;
  conEstado: boolean;
  alAbrir?: (p: PrecioDeProveedorDto) => void;
  vacio: ReactNode;
};

/** Precios de proveedor en tabla (tarjetas en el celular). El servidor ya los ordena: del más barato por unidad al más caro. */
export function ListaDePrecios({ precios, conProducto, conEstado, alAbrir, vacio }: Props) {
  return <Lista etiqueta="Precios de proveedores" columnas={columnas(conProducto, conEstado)} filas={precios} clave={(p) => p.id} {...(alAbrir && { onAbrir: alAbrir })} vacio={vacio} />;
}
