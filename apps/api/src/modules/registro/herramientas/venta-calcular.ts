import { calcularLineasDeMovimiento, exito } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { ID_DE_EJEMPLO, MODULO } from './comun.js';

// «Cuánto suma esta venta»: la cuenta del carrito del Mostrador (subtotales, total y vuelto) con la misma cuenta que usa el servidor
// al guardar. No lee ni escribe nada: sirve para que quien arma una venta (la pantalla o el asistente) no sume a mano.

export const ventaCalcular = definirHerramienta('venta_calcular', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Calcular cuánto suma una venta',
    paraQueSirve: 'Suma los productos de una venta (cantidad × precio de cada línea) y da el total en céntimos. Si indicas con cuánto paga el cliente, dice el vuelto o lo que falta. No guarda nada.',
    cuandoUsarla: 'Antes de registrar una venta de mostrador con «movimiento_registrar» o una venta fiada con «deuda_crear»: el monto que mandes es el total que devuelve esta herramienta, nunca una suma tuya.',
    campos: [
      { nombre: 'lineas', queSeAnota: 'Los productos: cada uno con productoId del catálogo o descripcion libre, unidad, cantidadMilesimas y precioUnitarioMilesimas (hasta 50).', ejemplo: `[{"productoId":"${ID_DE_EJEMPLO}","descripcion":"Tarjetas","unidad":"millar","cantidadMilesimas":2000,"precioUnitarioMilesimas":65000}]` },
      { nombre: 'recibidoCentimos', queSeAnota: 'Con cuánto paga el cliente, en céntimos (opcional): sirve para dar el vuelto.', ejemplo: '20000' },
    ],
    ejemploTecleado: 'cuánto suma 2 millares de tarjetas a S/ 65 y 1 sello a S/ 25, y me paga con S/ 200',
    ejemploHablado: 'cuánto sale dos millares de tarjetas y un sello, y cuánto le devuelvo si paga con doscientos',
    erroresComunes: ['La cantidad va en milésimas: 2 unidades son 2000.', 'El precio por unidad va en milésimas de sol: S/ 65 son 65000.'],
    relacionadas: ['movimiento_registrar', 'deuda_crear', 'deuda_crear_con_adelanto', 'productos_buscar'],
  },
  async ejecutar(args) {
    const { lineas, totalCentimos } = calcularLineasDeMovimiento(args.lineas);
    const recibido = args.recibidoCentimos ?? null;
    return exito({
      lineas,
      totalCentimos,
      recibidoCentimos: recibido,
      vueltoCentimos: recibido === null ? null : Math.max(0, recibido - totalCentimos),
      faltaCentimos: recibido === null ? null : Math.max(0, totalCentimos - recibido),
    });
  },
});
