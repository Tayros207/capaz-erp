import type { Centimos } from '@capaz/shared';
import { formatearSoles } from '../../../shared/formato/soles.ts';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { ETIQUETA_DE_MEDIO, type MedioDePago } from '../logica.ts';
import { MEDIOS, PLAZOS, type Plazo } from './fiado.ts';

type Props = {
  totalCentimos: number;
  aCuenta: Centimos | null;
  alDejar: (v: Centimos | null) => void;
  medio: MedioDePago;
  alElegirMedio: (m: MedioDePago) => void;
  plazo: Plazo;
  alElegirPlazo: (p: Plazo) => void;
};

/** Lo propio de fiar: cuánto deja ahora y cuándo paga el resto. */
export function CamposDeFiado({ totalCentimos, aCuenta, alDejar, medio, alElegirMedio, plazo, alElegirPlazo }: Props) {
  const resto = totalCentimos - (aCuenta ?? 0);
  return (
    <div className="flex flex-col gap-3">
      <CampoMonto etiqueta="¿Deja algo a cuenta?" valor={aCuenta} alCambiar={alDejar} ayuda="Si no deja nada, déjalo vacío." />
      {aCuenta ? <ChipsDeFiltro envolver etiqueta="Lo deja en" valor={medio} alCambiar={alElegirMedio} opciones={MEDIOS.map((m) => ({ valor: m, texto: ETIQUETA_DE_MEDIO[m] }))} /> : null}
      <ChipsDeFiltro envolver etiqueta="¿Cuándo paga?" valor={plazo} alCambiar={alElegirPlazo} opciones={PLAZOS.map((p) => ({ valor: p.valor, texto: p.texto }))} />
      {resto > 0 ? (
        <p role="status" className="rounded-control bg-aviso/10 px-3 py-2 font-titulo text-2xl font-semibold text-aviso tabular-nums">Queda debiendo {formatearSoles(resto)}</p>
      ) : (
        <p className="text-sm text-aviso">Si paga todo, elige arriba cómo paga.</p>
      )}
    </div>
  );
}
