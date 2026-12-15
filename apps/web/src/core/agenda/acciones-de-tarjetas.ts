import type { ApunteDto } from '@capaz/shared';
import { alternarHecho, moverApunte } from './acciones-de-apuntes.ts';
import { apuntesDelDia, vecinasAlMoverUno } from './logica-orden.ts';
import type { TarjetaDeTrabajo } from './logica-tarjetas.ts';

/** Lo que hacen las tarjetas de apuntes al tocarlas: marcar hecho, llevar a otro día y subir o bajar dentro de su día. */
export function manejadoresDeTarjetas(tarjetas: readonly TarjetaDeTrabajo[]) {
  const apuntes = tarjetas.flatMap((t) => (t.tipo === 'apunte' ? [t.apunte] : []));
  return {
    alAlternarHecho: (a: ApunteDto) => void alternarHecho(a),
    alMoverA: (a: ApunteDto, dia: string | null) => void moverApunte(a.id, { dia }),
    alOrdenar: (a: ApunteDto, sentido: 'subir' | 'bajar') => {
      const vecinas = vecinasAlMoverUno(apuntesDelDia(apuntes, a.dia), a.id, sentido);
      if (vecinas) void moverApunte(a.id, vecinas);
    },
  };
}
