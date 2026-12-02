import { useState } from 'react';
import type { Centimos, MaquinaDeTallerDto, TipoDeMantenimiento } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoTextarea } from '../../../shared/ui/campo-textarea.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from '../acciones.ts';
import { anotarMantenimiento } from './api.ts';

const TIPOS: Array<{ valor: TipoDeMantenimiento; texto: string }> = [
  { valor: 'preventivo', texto: 'Mantenimiento' },
  { valor: 'reparacion', texto: 'Reparación' },
];

function Formulario({ maquina, hoy, alCerrar }: { maquina: MaquinaDeTallerDto; hoy: string; alCerrar: () => void }) {
  const [tipo, setTipo] = useState<TipoDeMantenimiento>(maquina.paradaDesde ? 'reparacion' : 'preventivo');
  const [queSeHizo, setQueSeHizo] = useState('');
  const [costo, setCosto] = useState<Centimos | null>(null);
  const [quien, setQuien] = useState('');
  const [fecha, setFecha] = useState(hoy);
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    const bien = await resolverAccion(anotarMantenimiento({ maquinaId: maquina.id, tipo, queSeHizo: queSeHizo.trim(), fecha, costoCentimos: costo, quien: quien.trim() || null }), 'Anotado.');
    setGuardando(false);
    if (bien) alCerrar();
  }
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <ChipsDeFiltro envolver etiqueta="¿Qué fue?" valor={tipo} alCambiar={setTipo} opciones={TIPOS} />
      <p className="-mt-2 text-sm text-texto-suave">{tipo === 'preventivo' ? 'Vuelve a contar el plazo desde esta fecha.' : 'Se anota, pero no cambia cuándo le toca el mantenimiento.'}</p>
      <CampoTextarea etiqueta="¿Qué se hizo?" filas={3} maxLength={500} value={queSeHizo} onChange={(e) => setQueSeHizo(e.target.value)} />
      <CampoMonto etiqueta="¿Cuánto costó? (opcional)" ayuda="Solo se anota aquí. Si salió plata de la caja, regístralo también en Finanzas." valor={costo} alCambiar={setCosto} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo etiqueta="Fecha" type="date" max={hoy} value={fecha} onChange={(e) => setFecha(e.target.value)} />
        <Campo etiqueta="¿Quién lo hizo? (opcional)" maxLength={80} value={quien} onChange={(e) => setQuien(e.target.value)} />
      </div>
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando} disabled={!queSeHizo.trim() || !fecha}>Guardar</Boton>
      </div>
    </form>
  );
}

export function HojaDeMantenimiento({ maquina, hoy, alCerrar }: { maquina: MaquinaDeTallerDto | null; hoy: string; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={maquina !== null} alCerrar={alCerrar} titulo={maquina ? `Anotar: ${maquina.nombre}` : 'Anotar'}>
      {maquina ? <Formulario maquina={maquina} hoy={hoy} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
