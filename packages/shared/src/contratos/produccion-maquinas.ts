import { z } from 'zod';
import { contrato } from '../herramientas.js';

// Máquinas del taller y su mantenimiento. Cuándo toca se calcula al leer; el costo solo se anota (no crea gastos en Finanzas).

export const SITUACIONES_DE_MANTENIMIENTO = ['sin_plan', 'al_dia', 'pronto', 'vencido'] as const;
export type SituacionDeMantenimiento = (typeof SITUACIONES_DE_MANTENIMIENTO)[number];
export const TIPOS_DE_MANTENIMIENTO = ['preventivo', 'reparacion'] as const;
export type TipoDeMantenimiento = (typeof TIPOS_DE_MANTENIMIENTO)[number];

const dia = z.iso.date();
const texto = (max: number) => z.string().trim().max(max, { error: `Máximo ${max} caracteres.` });
const nombre = texto(80).min(1, { error: 'Ponle un nombre a la máquina.' });
const cadaDias = z.number().int().min(1, { error: 'Mínimo 1 día.' }).max(3650, { error: 'Máximo 3650 días.' });
const soloId = z.strictObject({ id: z.uuid() });

export const maquinaDeTallerSchema = z.strictObject({
  id: z.string(),
  nombre: z.string(),
  detalle: z.string().nullable(),
  cadaDias: z.number().int().nullable(),
  desdeEl: dia,
  paradaDesde: dia.nullable(),
  motivoParada: z.string().nullable(),
  ultimoPreventivo: dia.nullable(),
  /** Cuándo le toca; `null` sin plan. */
  proximo: dia.nullable(),
  situacion: z.enum(SITUACIONES_DE_MANTENIMIENTO),
  /** Días que faltan (negativo: días de atraso); `null` sin plan. */
  diasParaElProximo: z.number().int().nullable(),
  archivadaEn: z.iso.datetime().nullable(),
});
export type MaquinaDeTallerDto = z.infer<typeof maquinaDeTallerSchema>;

export const mantenimientoSchema = z.strictObject({
  id: z.string(),
  fecha: dia,
  tipo: z.enum(TIPOS_DE_MANTENIMIENTO),
  queSeHizo: z.string(),
  costoCentimos: z.number().int().safe().nullable(),
  quien: z.string().nullable(),
  anuladoEn: z.iso.datetime().nullable(),
});
export type MantenimientoDto = z.infer<typeof mantenimientoSchema>;

export const maquinaConHistorialSchema = z.strictObject({ maquina: maquinaDeTallerSchema, mantenimientos: z.array(mantenimientoSchema) });
export type MaquinaConHistorialDto = z.infer<typeof maquinaConHistorialSchema>;

export const crearMaquinaDeTallerSchema = z.strictObject({
  nombre,
  detalle: texto(200).nullish(),
  cadaDias: cadaDias.nullish(),
  /** Desde cuándo se cuenta (p. ej. la fecha del último mantenimiento); por defecto, hoy. */
  desdeEl: dia.optional(),
});

export const editarMaquinaDeTallerSchema = z
  .strictObject({ id: z.uuid(), nombre: nombre.optional(), detalle: texto(200).nullish(), cadaDias: cadaDias.nullish(), desdeEl: dia.optional() })
  .refine((v) => Object.entries(v).some(([k, x]) => k !== 'id' && x !== undefined), { error: 'Indica al menos un dato que cambiar.' });

export const anotarMantenimientoSchema = z.strictObject({
  maquinaId: z.uuid(),
  tipo: z.enum(TIPOS_DE_MANTENIMIENTO).default('preventivo'),
  queSeHizo: texto(500).min(1, { error: 'Escribe qué se hizo.' }),
  fecha: dia.optional(),
  costoCentimos: z.number().int().safe().min(0).nullish(),
  quien: texto(80).nullish(),
});

export const contratosDeProduccionMaquinas = {
  produccion_maquinas_listar: contrato(z.strictObject({ incluirArchivadas: z.boolean().default(false) }), z.strictObject({ items: z.array(maquinaDeTallerSchema) })),
  produccion_maquina_ver: contrato(soloId, maquinaConHistorialSchema),
  produccion_maquina_crear: contrato(crearMaquinaDeTallerSchema, maquinaDeTallerSchema),
  produccion_maquina_editar: contrato(editarMaquinaDeTallerSchema, maquinaDeTallerSchema),
  produccion_maquina_archivar: contrato(soloId, maquinaDeTallerSchema),
  produccion_maquina_restaurar: contrato(soloId, maquinaDeTallerSchema),
  produccion_maquina_parar: contrato(z.strictObject({ id: z.uuid(), motivo: texto(200).nullish(), desde: dia.optional() }), maquinaDeTallerSchema),
  produccion_maquina_reactivar: contrato(soloId, maquinaDeTallerSchema),
  produccion_mantenimiento_anotar: contrato(anotarMantenimientoSchema, maquinaConHistorialSchema),
  produccion_mantenimiento_anular: contrato(soloId, maquinaConHistorialSchema),
} as const;
