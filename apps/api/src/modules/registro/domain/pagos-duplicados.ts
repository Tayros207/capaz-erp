import { diasEntreDias, DIAS_DE_TOLERANCIA_DE_DUPLICADO } from '@capaz/shared';

// Regla 8 de la §5: mismo proveedor, mismo monto y vencimiento a ±3 días avisa antes de crear; se confirma para seguir.

export type PagoComparable = { proveedorId: string; montoCentimos: number; venceEn: string };

export function esPosibleDuplicado(nuevo: PagoComparable, existente: PagoComparable): boolean {
  return (
    nuevo.proveedorId === existente.proveedorId &&
    nuevo.montoCentimos === existente.montoCentimos &&
    Math.abs(diasEntreDias(nuevo.venceEn, existente.venceEn)) <= DIAS_DE_TOLERANCIA_DE_DUPLICADO
  );
}

export function posiblesDuplicados<T extends PagoComparable>(nuevo: PagoComparable, existentes: readonly T[]): T[] {
  return existentes.filter((e) => esPosibleDuplicado(nuevo, e));
}
