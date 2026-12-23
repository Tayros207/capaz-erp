import { useQuery } from '@tanstack/react-query';
import { ORIGEN_COMPROBANTE, ORIGEN_FACTURA_DE_PROVEEDOR, type ComprobanteDto } from '@capaz/shared';
import { clienteDeConsultas } from '../../../../shared/api/cliente-de-consultas.ts';
import { datosOError } from '../../../../shared/api/consultas.ts';
import { llamar } from '../../../../shared/api/herramientas.ts';
import { accesoA, motivoDeAcceso } from '../../../../shared/sesion/acceso.ts';
import { useYo } from '../../../../shared/sesion/use-yo.ts';
import { formatearCantidad } from '../../../../shared/formato/milesimas.ts';
import type { Opcion } from '../../../../shared/ui/selector-de-registro.tsx';
import { CLAVE_REGISTRO } from '../../claves.ts';

// Lecturas de la ficha de una compra. Inventario y Compras se leen por sus herramientas, con los permisos de quien mira.

const claveDeCompra = (primeroId: string) => [...CLAVE_REGISTRO, 'comprobantes', 'compra', primeroId] as const;

/** Tras dar entrada o pagar: cambia la ficha, el dinero y el inventario. */
export const refrescarCompra = () => Promise.all([clienteDeConsultas.invalidateQueries({ queryKey: CLAVE_REGISTRO }), clienteDeConsultas.invalidateQueries({ queryKey: ['insumos'] })]);

export type OpcionDeArticulo = Opcion & { unidad: string };
export async function buscarArticulos(buscar: string): Promise<OpcionDeArticulo[]> {
  const { items } = datosOError(await llamar('articulos_listar', { buscar, limite: 8 }));
  return items.map((a) => ({ id: a.id, nombre: a.nombre, unidad: a.unidad, detalle: `Hay ${formatearCantidad(a.existenciaTotalMilesimas, a.unidad)}` }));
}

export function useAccesoAlInventario(): 'si' | 'sin_acceso' | 'no_aplica' {
  const yo = useYo();
  const motivo = motivoDeAcceso(yo, 'insumos');
  if (motivo === null || motivo === 'no_contratado') return 'no_aplica';
  return accesoA(yo, 'insumos') ? 'si' : 'sin_acceso';
}

export function useEnlacesDeLaCompra(c: ComprobanteDto) {
  const yo = useYo();
  const inventario = useAccesoAlInventario();
  const base = claveDeCompra(c.primeroId);
  const pago = useQuery({ queryKey: [...base, 'pago', c.id], queryFn: async () => datosOError(await llamar('comprobante_enlaces_ver', { id: c.id })) });
  const entradas = useQuery({
    queryKey: [...base, 'entradas'],
    queryFn: async () => datosOError(await llamar('existencias_movimientos_listar', { origenTipo: ORIGEN_COMPROBANTE, origenId: c.primeroId, limite: 100 })).items,
    enabled: inventario === 'si',
  });
  const deCompras = c.origenTipo === ORIGEN_FACTURA_DE_PROVEEDOR && c.origenId !== null;
  const factura = useQuery({
    queryKey: [...base, 'factura'],
    queryFn: async () => datosOError(await llamar('factura_ver', { id: c.origenId as string })),
    enabled: deCompras && !!accesoA(yo, 'compras'),
  });
  return { inventario, pago, entradas, factura, cargando: pago.isLoading || entradas.isLoading || factura.isLoading };
}

/** Las órdenes ya recibidas de ese proveedor: si esta compra es una de ellas, su entrada ya está anotada. */
export function useOrdenesRecibidas(proveedorId: string | null) {
  const yo = useYo();
  return useQuery({
    queryKey: [...CLAVE_REGISTRO, 'comprobantes', 'ordenes-recibidas', proveedorId],
    queryFn: async () => {
      const grupos = await Promise.all((['recibida', 'recibida_parcial'] as const).map(async (estado) => datosOError(await llamar('compras_listar', { proveedorId: proveedorId as string, estado, limite: 3 })).items));
      return grupos.flat();
    },
    enabled: proveedorId !== null && !!accesoA(yo, 'compras'),
  });
}
