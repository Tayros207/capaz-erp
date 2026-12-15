import { z } from 'zod';
import { contrato } from '../herramientas.js';
import { paginaSchema } from '../listado.js';

// Apuntes del tablero de trabajo (0052; docs/PLAN-TABLERO-DE-TRABAJO.md): lo que alguien anota para un día
// («comprar cartulina», «revisar prueba de color»). Viven en el núcleo y se muestran junto a lo que el ERP ya sabe.
// La fecha manda (D1): no hay columna guardada; «hoy», «atrasado» y «sin fecha» salen de `dia` y de si está hecho.
// Todo texto es texto: el servidor nunca lo interpreta como HTML y la pantalla lo muestra escapado.

export const ACCIONES_DE_APUNTE = ['creado', 'editado', 'movido', 'hecho', 'reabierto', 'archivado'] as const;
export type AccionDeApunte = (typeof ACCIONES_DE_APUNTE)[number];

/** A qué se refiere un apunte; sin llave foránea (el núcleo no conoce los módulos), así que el id puede dejar de existir. */
export const TIPOS_DE_ENLACE_DE_APUNTE = ['pedido', 'cliente', 'deuda', 'pago'] as const;
export type TipoDeEnlaceDeApunte = (typeof TIPOS_DE_ENLACE_DE_APUNTE)[number];

/** Quién ve un apunte. Hoy solo la empresa entera (D6); el campo ya existe para restringir después sin cambiar la estructura. */
export const VISIBILIDADES_DE_APUNTE = ['empresa'] as const;

export const FILTROS_DE_HECHOS = ['no', 'si', 'todos'] as const;

export const MAXIMO_DE_TITULO_DE_APUNTE = 200;
export const MAXIMO_DE_DETALLE_DE_APUNTE = 2000;
export const MAXIMO_DE_ETIQUETA_DE_APUNTE = 30;
export const MAXIMO_DE_PASOS_DE_APUNTE = 20;
export const MAXIMO_DE_PASO_DE_APUNTE = 200;

/** Años que admite `dia`: fuera de ese rango casi seguro es un error de tecleo. */
export const PRIMER_ANIO_DE_APUNTE = 2000;
export const ULTIMO_ANIO_DE_APUNTE = 2100;

const sinNulo = (t: string) => !t.includes('\u0000');
const SIN_NULO = { error: 'El texto tiene un carácter que no se admite.' } as const;

/** Texto obligatorio: recortado, con algo escrito y con tope. */
const textoDe = (max: number, vacio: string) =>
  z.string().trim().min(1, { error: vacio }).max(max, { error: `Admite hasta ${max} letras.` }).refine(sinNulo, SIN_NULO);
/** Texto opcional: vacío o `null` lo deja sin dato. */
const textoOpcionalDe = (max: number) => z.string().trim().max(max, { error: `Admite hasta ${max} letras.` }).refine(sinNulo, SIN_NULO).nullish();

const diaDeApunte = z.iso
  .date()
  .refine((d) => Number(d.slice(0, 4)) >= PRIMER_ANIO_DE_APUNTE && Number(d.slice(0, 4)) <= ULTIMO_ANIO_DE_APUNTE, { error: 'Revisa el día: el año no es razonable.' });

export const pasoDeApunteSchema = z.strictObject({ texto: textoDe(MAXIMO_DE_PASO_DE_APUNTE, 'Escribe el paso.'), hecho: z.boolean() });
export type PasoDeApunte = z.infer<typeof pasoDeApunteSchema>;

const pasosSchema = z.array(pasoDeApunteSchema).max(MAXIMO_DE_PASOS_DE_APUNTE, { error: 'Un apunte admite hasta 20 pasos.' });

export const enlaceDeApunteSchema = z.strictObject({
  tipo: z.enum(TIPOS_DE_ENLACE_DE_APUNTE),
  id: z.string().trim().min(1).max(100).refine(sinNulo, SIN_NULO),
});
export type EnlaceDeApunte = z.infer<typeof enlaceDeApunteSchema>;

export const apunteSchema = z.strictObject({
  id: z.string(),
  titulo: z.string(),
  detalle: z.string().nullable(),
  /** Día `AAAA-MM-DD` de la empresa; `null` = sin fecha. */
  dia: z.iso.date().nullable(),
  /** Con fecha anterior a hoy y sin hacer. */
  atrasado: z.boolean(),
  responsableId: z.string().nullable(),
  responsableNombre: z.string().nullable(),
  etiqueta: z.string().nullable(),
  pasos: z.array(pasoDeApunteSchema),
  enlace: enlaceDeApunteSchema.nullable(),
  /** Orden dentro de su día (menor primero). Solo sirve para ordenar: no es un número que se muestre. */
  posicion: z.number(),
  visibilidad: z.enum(VISIBILIDADES_DE_APUNTE),
  hecho: z.boolean(),
  hechoEn: z.iso.datetime().nullable(),
  hechoPor: z.string().nullable(),
  creadoPor: z.string(),
  creadoPorNombre: z.string().nullable(),
  creadoEn: z.iso.datetime(),
  actualizadoEn: z.iso.datetime(),
});
export type ApunteDto = z.infer<typeof apunteSchema>;

export const listarApuntesSchema = z
  .strictObject({
    ...paginaSchema.shape,
    /** Primer día (incluido). */
    desde: diaDeApunte.optional(),
    /** Último día (incluido). */
    hasta: diaDeApunte.optional(),
    /** Con `desde`: suma también lo atrasado (anterior a `desde`, sin hacer). */
    incluirAtrasados: z.boolean().default(false),
    /** Solo los que no tienen fecha. No se combina con `desde` ni `hasta`. */
    sinFecha: z.boolean().default(false),
    /** `no` (por defecto): solo los pendientes; `si`: solo los hechos; `todos`. */
    hechos: z.enum(FILTROS_DE_HECHOS).default('no'),
    /** Solo los que tienen como responsable a quien pregunta («mis cosas»). */
    misCosas: z.boolean().default(false),
    responsableId: z.string().trim().min(1).max(100).optional(),
    etiqueta: z.string().trim().min(1).max(MAXIMO_DE_ETIQUETA_DE_APUNTE).optional(),
    /** Parte del título, del detalle o de la etiqueta. */
    texto: z.string().trim().min(1).max(80).optional(),
  })
  .refine((v) => !v.sinFecha || (v.desde === undefined && v.hasta === undefined), { error: 'Sin fecha no se combina con un rango de días.' })
  .refine((v) => v.desde === undefined || v.hasta === undefined || v.desde <= v.hasta, { error: 'El rango empieza antes de terminar.' });

export const crearApunteSchema = z.strictObject({
  titulo: textoDe(MAXIMO_DE_TITULO_DE_APUNTE, 'Escribe el apunte.'),
  detalle: textoOpcionalDe(MAXIMO_DE_DETALLE_DE_APUNTE),
  dia: diaDeApunte.nullish(),
  responsableId: z.string().trim().min(1).max(100).nullish(),
  etiqueta: textoOpcionalDe(MAXIMO_DE_ETIQUETA_DE_APUNTE),
  pasos: pasosSchema.default([]),
  enlace: enlaceDeApunteSchema.nullish(),
});

/** Solo lo que llega cambia; `null` quita (detalle, responsable, etiqueta, enlace). El día y el lugar se mueven con `apunte_mover`. */
export const editarApunteSchema = z
  .strictObject({
    id: z.uuid(),
    titulo: textoDe(MAXIMO_DE_TITULO_DE_APUNTE, 'Escribe el apunte.').optional(),
    detalle: textoOpcionalDe(MAXIMO_DE_DETALLE_DE_APUNTE),
    responsableId: z.string().trim().min(1).max(100).nullish(),
    etiqueta: textoOpcionalDe(MAXIMO_DE_ETIQUETA_DE_APUNTE),
    /** Reemplaza todos los pasos. */
    pasos: pasosSchema.optional(),
    enlace: enlaceDeApunteSchema.nullish(),
  })
  .refine((v) => Object.entries(v).some(([k, x]) => k !== 'id' && x !== undefined), { error: 'Indica al menos un dato que cambiar.' });

/**
 * Cambia el día (`dia: null` lo deja sin fecha; sin `dia`, se queda en el suyo) y/o el lugar: `despuesDeId` es el apunte que
 * quedará justo antes y `antesDeId` el que quedará justo después (con uno basta; el otro lado se deduce). Sin ninguno, va al final.
 */
export const moverApunteSchema = z
  .strictObject({
    id: z.uuid(),
    dia: diaDeApunte.nullable().optional(),
    despuesDeId: z.uuid().optional(),
    antesDeId: z.uuid().optional(),
  })
  .refine((v) => v.dia !== undefined || v.despuesDeId !== undefined || v.antesDeId !== undefined, { error: 'Indica el día o el lugar al que va.' })
  .refine((v) => v.despuesDeId !== v.id && v.antesDeId !== v.id, { error: 'Un apunte no puede ir antes ni después de sí mismo.' });

export const marcarApunteSchema = z.strictObject({ id: z.uuid(), hecho: z.boolean().default(true) });

export const pasarApuntesSchema = z.strictObject({
  /** Solo los que tienen como responsable a quien lo pide. */
  soloMios: z.boolean().default(false),
});

export const apuntesPasadosSchema = z.strictObject({
  /** El día al que pasaron (mañana, en la zona de la empresa). */
  dia: z.iso.date(),
  movidos: z.number().int(),
});

export const eventoDeApunteSchema = z.strictObject({
  id: z.string(),
  accion: z.enum(ACCIONES_DE_APUNTE),
  diaAnterior: z.iso.date().nullable(),
  diaNuevo: z.iso.date().nullable(),
  usuarioId: z.string(),
  usuarioNombre: z.string().nullable(),
  creadoEn: z.iso.datetime(),
});
export type EventoDeApunteDto = z.infer<typeof eventoDeApunteSchema>;

const soloId = z.strictObject({ id: z.uuid() });

export const contratosDeApuntes = {
  apuntes_listar: contrato(listarApuntesSchema, z.strictObject({ items: z.array(apunteSchema), siguiente: z.string().nullable(), hoy: z.iso.date() })),
  apunte_crear: contrato(crearApunteSchema, apunteSchema),
  apunte_editar: contrato(editarApunteSchema, apunteSchema),
  apunte_mover: contrato(moverApunteSchema, apunteSchema),
  apunte_hecho: contrato(marcarApunteSchema, apunteSchema),
  apunte_archivar: contrato(soloId, apunteSchema),
  apuntes_pasar_a_manana: contrato(pasarApuntesSchema, apuntesPasadosSchema),
  apunte_historial: contrato(soloId, z.strictObject({ items: z.array(eventoDeApunteSchema) })),
} as const;

export const eventosDeApuntes = {} as const;
