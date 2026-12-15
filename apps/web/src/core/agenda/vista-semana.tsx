import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { ApunteDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { Tablero } from '../../shared/ui/tablero.tsx';
import type { Arrastre } from '../../shared/ui/use-arrastre.ts';
import { anotar, moverApunte } from './acciones-de-apuntes.ts';
import { manejadoresDeTarjetas } from './acciones-de-tarjetas.ts';
import { AltaRapida } from './alta-rapida.tsx';
import { masDias, nombreDelDia } from './logica.ts';
import { vecinasAlSoltarSobre } from './logica-orden.ts';
import { destinosDeDia, diasVisibles, lunesDe, nombreCortoDeDia, rotuloDeSemana } from './logica-semana.ts';
import { agruparPorDia, hayAlgoEn, type TarjetaDeTrabajo } from './logica-tarjetas.ts';
import { TarjetaDeTrabajoVista } from './tarjeta-de-trabajo.tsx';

type Props = {
  tarjetas: readonly TarjetaDeTrabajo[];
  hoy: string;
  lunes: string;
  alCambiarSemana: (lunes: string) => void;
  puedeEditar: boolean;
  responsableDeAlta?: string;
  alAbrir: (a: ApunteDto) => void;
};

/** Arrastrar un apunte lo lleva a ese día (al final) o, si se suelta sobre otro apunte, justo antes de él. Es un atajo: el menú de la tarjeta hace lo mismo. */
function arrastreDeApuntes(editar: boolean): Arrastre<TarjetaDeTrabajo> {
  return {
    puedeArrastrar: (t) => editar && t.tipo === 'apunte',
    puedeSoltar: (t) => t.tipo === 'apunte',
    alSoltar: (t, dia) => { if (t.tipo === 'apunte' && t.dia !== dia) void moverApunte(t.apunte.id, { dia }); },
    alSoltarSobre: (t, dia, destino) => {
      if (t.tipo !== 'apunte') return;
      if (destino.tipo !== 'apunte') return void (t.dia !== dia && moverApunte(t.apunte.id, { dia }));
      const vecinas = vecinasAlSoltarSobre(t.apunte.id, destino.apunte.id);
      if (vecinas) void moverApunte(t.apunte.id, { dia, ...vecinas });
    },
  };
}

function BarraDeSemana({ lunes, hoy, alCambiar }: { lunes: string; hoy: string; alCambiar: (l: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Boton aria-label="Semana anterior" onClick={() => alCambiar(masDias(lunes, -7))}><ChevronLeft aria-hidden className="size-4" /></Boton>
      <h2 aria-live="polite" className="min-w-44 text-center font-titulo text-lg font-semibold">{rotuloDeSemana(lunes)}</h2>
      <Boton aria-label="Semana siguiente" onClick={() => alCambiar(masDias(lunes, 7))}><ChevronRight aria-hidden className="size-4" /></Boton>
      <Boton onClick={() => alCambiar(lunesDe(hoy))}>Esta semana</Boton>
    </div>
  );
}

/** «Semana»: lunes a sábado (domingo si hay algo), hoy marcado. Se arrastra un apunte a otro día o se usa «Mover a…». */
export function VistaSemana({ tarjetas, hoy, lunes, alCambiarSemana, puedeEditar, responsableDeAlta, alAbrir }: Props) {
  const dias = diasVisibles(lunes, hayAlgoEn(tarjetas, masDias(lunes, 6)));
  const [diaDeAlta, setDiaDeAlta] = useState('');
  const dia = dias.includes(diaDeAlta) ? diaDeAlta : dias.includes(hoy) ? hoy : dias[0]!;
  const porDia = agruparPorDia(tarjetas, dias);
  const manejadores = manejadoresDeTarjetas(tarjetas);
  const columnas = dias.map((d) => ({ id: d, titulo: nombreCortoDeDia(d, hoy), filas: porDia.get(d) ?? [] }));
  return (
    <div className="flex flex-col gap-4">
      <BarraDeSemana lunes={lunes} hoy={hoy} alCambiar={alCambiarSemana} />
      {puedeEditar ? (
        <AltaRapida
          paraCuando={dia === hoy ? 'hoy' : `el ${nombreDelDia(dia)}`} alCrear={(t) => anotar(t, dia, responsableDeAlta)}
          extra={<CampoSelect etiqueta="Para el día" value={dia} onChange={(e) => setDiaDeAlta(e.target.value)}>{dias.map((d) => <option key={d} value={d}>{nombreCortoDeDia(d, hoy)}</option>)}</CampoSelect>}
        />
      ) : null}
      <Tablero
        etiqueta="Semana de trabajo" columnas={columnas} clave={(t) => t.clave} inicial={dias.includes(hoy) ? hoy : dias[0]} vacio="Nada este día" arrastre={arrastreDeApuntes(puedeEditar)}
        tarjeta={(t) => <TarjetaDeTrabajoVista tarjeta={t} hoy={hoy} puedeEditar={puedeEditar} destinos={destinosDeDia(dias, hoy, t.dia)} alAbrir={alAbrir} {...manejadores} alOrdenar={manejadores.alOrdenar} />}
      />
      <p className="text-sm text-texto-suave">Arrastra un apunte a otro día, o usa «Mover a…» en su menú. Las entregas, cobros y pagos se mueven en su propia pantalla.</p>
    </div>
  );
}
