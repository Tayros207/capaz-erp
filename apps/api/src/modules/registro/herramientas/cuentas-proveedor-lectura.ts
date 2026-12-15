import { exito, rechazo } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { decodificarCursorPorInstante } from '../domain/cursor.js';
import { listarCuentas } from '../repositories/cuentas-de-proveedor.repository.js';
import { MODULO } from './comun.js';
import { aCuentaDeProveedorDto } from './pagos-mapeo.js';
import { ID_DE_PROVEEDOR_DE_EJEMPLO } from './pagos-comun.js';

// Lista de las cuentas de destino de los proveedores. Solo banco, tipo, últimos 4, titular y estado: el número completo sale
// únicamente por `cuenta_proveedor_ver_numero`, que deja constancia de quién lo vio.

export const cuentasProveedorListar = definirHerramienta('cuentas_proveedor_listar', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Listar las cuentas de los proveedores',
    paraQueSirve: 'Muestra dónde se le paga a cada proveedor: banco, tipo de número, últimas 4 cifras, titular, moneda y si la cuenta está pendiente, verificada o inactiva. Nunca el número completo.',
    cuandoUsarla: 'Para elegir la cuenta de un pago, revisar cuáles faltan verificar o ver las cuentas de un proveedor.',
    campos: [
      { nombre: 'proveedorId', queSeAnota: 'Solo las cuentas de ese proveedor (opcional).', ejemplo: ID_DE_PROVEEDOR_DE_EJEMPLO },
      { nombre: 'incluirInactivas', queSeAnota: 'true para ver también las que ya no se usan (por defecto, no).', ejemplo: 'false' },
      { nombre: 'limite', queSeAnota: 'Cuántas por página, hasta 100 (por defecto 25).', ejemplo: '25' },
    ],
    ejemploTecleado: 'ver las cuentas de Papelera Lima',
    ejemploHablado: 'a qué cuenta le pagamos a Papelera Lima',
    erroresComunes: ['El cursor de la página no es válido: vuelve a empezar desde la primera.'],
    relacionadas: ['cuenta_proveedor_guardar', 'cuenta_proveedor_verificar', 'cuenta_proveedor_ver_numero'],
  },
  async ejecutar(args, ctx, tx) {
    const cursor = args.cursor ? decodificarCursorPorInstante(args.cursor) : null;
    if (args.cursor && !cursor) return rechazo('argumentos_invalidos', 'El cursor no es válido.');
    const r = await listarCuentas(tx, ctx, { limite: args.limite, cursor, proveedorId: args.proveedorId, incluirInactivas: args.incluirInactivas });
    return exito({ items: r.items.map(aCuentaDeProveedorDto), siguiente: r.siguiente });
  },
});
