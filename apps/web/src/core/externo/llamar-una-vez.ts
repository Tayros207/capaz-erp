import { CONTRATOS, type EntradaDe, type NombreDeHerramienta, type Respuesta, type SalidaDe } from '@capaz/shared';
import { anotarLlamada } from '../../shared/api/llamador/almacen.ts';
import { crearLlamadorEnSerie } from '../../shared/api/llamador/llamar.ts';
import { enviarHerramienta } from '../../shared/api/llamador/transporte.ts';

// Lo que sale a una plataforma ajena NO se reintenta solo. Allá un «sin conexión» puede querer decir «tardó demasiado»
// después de haber hecho el cambio o de haber gastado la autorización: repetirlo taparía ese aviso con otro.

const enSerie = crearLlamadorEnSerie({
  enviar: (nombre, args, confirmacion, clave) => enviarHerramienta(nombre, args, confirmacion, clave, CONTRATOS[nombre as NombreDeHerramienta].salida),
  anotar: anotarLlamada,
  nuevaClave: () => crypto.randomUUID(),
  esperar: () => Promise.resolve(),
  reintentos: 0,
});

export function llamarUnaVez<N extends NombreDeHerramienta>(nombre: N, args: EntradaDe<N>): Promise<Respuesta<SalidaDe<N>>> {
  return enSerie(nombre, args) as Promise<Respuesta<SalidaDe<N>>>;
}
