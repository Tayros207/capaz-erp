import type { MovimientoDeListadoDto, MovimientoDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import type { Columna } from '../../shared/ui/datos/lista-tipos.ts';
import { AvanceDeTrabajo, CuentasDeTrabajo, DetalleDeTrabajo, FechaDeTrabajo, type Acciones } from './celdas-por-trabajo.tsx';
import { CuentaYMedio, DetalleDeMovimiento, FechaYCodigo, Monto } from './detalle-de-movimiento.tsx';
import { esAgrupada } from './logica-movimientos.ts';

// Columnas de Movimientos: «Pago por pago» (una fila por movimiento, también en la Papelera) y «Por trabajo» (los pagos
// de una deuda juntos en una fila). Las celdas principales no llevan botones: en el celular van dentro de uno.

export const COLUMNAS_PAGO_POR_PAGO: Array<Columna<MovimientoDto>> = [
  { id: 'fecha', titulo: 'Fecha', sinCorte: true, celda: (m) => <FechaYCodigo m={m} /> },
  { id: 'detalle', titulo: 'Detalle', principal: true, celda: (m) => <DetalleDeMovimiento m={m} /> },
  { id: 'categoria', titulo: 'Categoría', celda: (m) => m.categoriaNombre ?? '—' },
  { id: 'cuenta', titulo: 'Cuenta', celda: (m) => <CuentaYMedio m={m} /> },
  { id: 'monto', titulo: 'Monto', alinear: 'derecha', celda: (m) => <Monto m={m} /> },
];

export const COLUMNAS_DE_PAPELERA: Array<Columna<MovimientoDto>> = [...COLUMNAS_PAGO_POR_PAGO, { id: 'motivo', titulo: 'Motivo', celda: (m) => m.motivoAnulacion ?? '—' }];

/** El botón de cada fila vigente para mandarla a la Papelera (no borra: anula, y desde allí se restaura). */
export function columnaDePapelera<T extends MovimientoDto>(alQuitar: (m: T) => void): Columna<T> {
  return {
    id: 'quitar', titulo: 'Quitar', alinear: 'derecha',
    celda: (m) => (m.estado === 'anulado' ? null : (
      // El botón no debe abrir además la ficha (la fila entera es clicable en la tabla).
      <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
        <Boton variante="fantasma" icono="borrar" aria-label={`Mover a la papelera ${m.codigo}`} title="Mover a la papelera" onClick={() => alQuitar(m)} />
      </span>
    )),
  };
}

/** «Por trabajo»: las filas sueltas (sin deuda, transferencias) se ven igual que en «Pago por pago». */
export function columnasPorTrabajo(acciones: Acciones): Array<Columna<MovimientoDeListadoDto>> {
  return [
    {
      id: 'fecha', titulo: 'Fecha', sinCorte: true,
      celda: (m) => (esAgrupada(m) ? <FechaDeTrabajo m={m} /> : <FechaYCodigo m={m} />),
    },
    { id: 'detalle', titulo: 'Detalle', principal: true, celda: (m) => (esAgrupada(m) ? <DetalleDeTrabajo m={m} /> : <DetalleDeMovimiento m={m} />) },
    { id: 'categoria', titulo: 'Categoría', celda: (m) => m.categoriaNombre ?? '—' },
    { id: 'cuenta', titulo: 'Cuenta', celda: (m) => (esAgrupada(m) ? <CuentasDeTrabajo g={m.grupo} /> : <CuentaYMedio m={m} />) },
    { id: 'monto', titulo: 'Monto', alinear: 'derecha', celda: (m) => <Monto m={esAgrupada(m) ? { ...m, montoCentimos: m.grupo.sumaCentimos } : m} /> },
    { id: 'avance', titulo: 'Avance', celda: (m) => (esAgrupada(m) ? <AvanceDeTrabajo m={m} acciones={acciones} /> : <span className="text-texto-suave">—</span>) },
  ];
}
