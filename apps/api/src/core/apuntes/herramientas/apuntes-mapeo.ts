import type { ApunteDto, EventoDeApunteDto } from '@capaz/shared';
import { estaAtrasado } from '../domain/dias.js';
import type { Apunte, EventoDeApunte } from '../repositories/apuntes.repository.js';

/** `hoy` es el día de la empresa (`AAAA-MM-DD`): decide `atrasado`. */
export const aApunteDto = (f: Apunte, hoy: string): ApunteDto => ({
  id: f.id,
  titulo: f.titulo,
  detalle: f.detalle,
  dia: f.dia,
  atrasado: estaAtrasado(f.dia, f.hechoEn !== null, hoy),
  responsableId: f.responsableId,
  responsableNombre: f.responsableNombre,
  etiqueta: f.etiqueta,
  pasos: f.pasos,
  enlace: f.enlaceTipo !== null && f.enlaceId !== null ? { tipo: f.enlaceTipo as NonNullable<ApunteDto['enlace']>['tipo'], id: f.enlaceId } : null,
  posicion: f.posicion,
  visibilidad: 'empresa',
  hecho: f.hechoEn !== null,
  hechoEn: f.hechoEn?.toISOString() ?? null,
  hechoPor: f.hechoPor,
  creadoPor: f.creadoPor,
  creadoPorNombre: f.creadoPorNombre,
  creadoEn: f.creadoEn.toISOString(),
  actualizadoEn: f.actualizadoEn.toISOString(),
});

export const aEventoDto = (e: EventoDeApunte): EventoDeApunteDto => ({
  id: e.id,
  accion: e.accion,
  diaAnterior: e.diaAnterior,
  diaNuevo: e.diaNuevo,
  usuarioId: e.usuarioId,
  usuarioNombre: e.usuarioNombre,
  creadoEn: e.creadoEn.toISOString(),
});
