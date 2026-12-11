import { eq } from 'drizzle-orm';
import { POLITICA_FISCAL_POR_DEFECTO, type PoliticaFiscal, type PoliticaFiscalDto, type ReglaDeSerie, type Regimen } from '@capaz/shared';
import { registroPoliticaFiscal } from '../../../db/esquema/registro.js';
import type { ContextoDeEmpresa, Transaccion } from '../../../infra/database/con-empresa.js';

// Repositorio de la política fiscal (una fila por empresa). Sin fila rigen los valores de partida de `@capaz/shared`.

const p = registroPoliticaFiscal;
type Fila = typeof p.$inferSelect;

const aDto = (f: Fila): PoliticaFiscalDto => ({
  regimen: f.regimen as Regimen,
  tasaDeRentaMilesimas: f.tasaDeRentaMilesimas,
  tasaIgvMilesimas: f.tasaIgvMilesimas,
  mesesParaUsarCredito: f.mesesParaUsarCredito,
  reglasDeSerie: f.reglasDeSerie as ReglaDeSerie[],
  personalizada: true,
});

export async function leerPoliticaFiscal(tx: Transaccion, ctx: ContextoDeEmpresa): Promise<PoliticaFiscalDto> {
  const [fila] = await tx.select().from(p).where(eq(p.tenantId, ctx.empresaId));
  return fila ? aDto(fila) : { ...POLITICA_FISCAL_POR_DEFECTO, personalizada: false };
}

/** Crea la fila o cambia la que hay: la política se guarda entera, nunca a pedazos. */
export async function guardarPoliticaFiscal(tx: Transaccion, ctx: ContextoDeEmpresa, politica: PoliticaFiscal): Promise<PoliticaFiscalDto> {
  const valores = { ...politica, actualizadoPor: ctx.usuarioId };
  const [fila] = await tx
    .insert(p)
    .values({ ...valores, tenantId: ctx.empresaId })
    .onConflictDoUpdate({ target: p.tenantId, set: { ...valores, actualizadoEn: new Date() } })
    .returning();
  if (!fila) throw new Error('No se pudo guardar la política fiscal.');
  return aDto(fila);
}
