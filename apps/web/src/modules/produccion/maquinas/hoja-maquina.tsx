import { useState } from 'react';
import type { MaquinaDeTallerDto } from '@capaz/shared';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { ChipsDeFiltro } from '../../../shared/ui/chips-de-filtro.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { resolverAccion } from '../acciones.ts';
import { crearMaquina, editarMaquina } from './api.ts';
import { PERIODOS, argumentosDeAlta, argumentosDeCambio, formularioDeMaquina } from './logica.ts';

function Formulario({ maquina, hoy, alCerrar }: { maquina: MaquinaDeTallerDto | null; hoy: string; alCerrar: () => void }) {
  const [f, setF] = useState(() => formularioDeMaquina(maquina));
  const [guardando, setGuardando] = useState(false);
  async function guardar() {
    setGuardando(true);
    const llamada = maquina ? editarMaquina(argumentosDeCambio(maquina.id, f)) : crearMaquina(argumentosDeAlta(f));
    const bien = await resolverAccion(llamada, maquina ? 'Cambios guardados.' : 'Máquina anotada.');
    setGuardando(false);
    if (bien) alCerrar();
  }
  // Un periodo escrito a mano (o por el asistente) también se ofrece, para no cambiarlo sin querer.
  const periodos = PERIODOS.some((p) => p.valor === f.cadaDias) ? [...PERIODOS] : [{ valor: f.cadaDias, texto: `Cada ${f.cadaDias} días` }, ...PERIODOS];
  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
      <Campo etiqueta="Nombre" placeholder="Guillotina, plastificadora, láser…" maxLength={80} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
      <Campo etiqueta="Marca o modelo (opcional)" maxLength={200} value={f.detalle} onChange={(e) => setF({ ...f, detalle: e.target.value })} />
      <ChipsDeFiltro envolver etiqueta="¿Cada cuánto le toca mantenimiento?" valor={f.cadaDias} alCambiar={(cadaDias) => setF({ ...f, cadaDias })} opciones={periodos.map((p) => ({ valor: p.valor as string, texto: p.texto }))} />
      {f.cadaDias === '0' ? null : <Campo etiqueta="¿Cuándo fue el último? (opcional)" ayuda="Se cuenta desde esa fecha; vacío es desde hoy." type="date" max={hoy} value={f.desdeEl} onChange={(e) => setF({ ...f, desdeEl: e.target.value })} />}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando} disabled={!f.nombre.trim()}>Guardar</Boton>
      </div>
    </form>
  );
}

export function HojaDeMaquina({ abierto, maquina, hoy, alCerrar }: { abierto: boolean; maquina: MaquinaDeTallerDto | null; hoy: string; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={abierto} alCerrar={alCerrar} titulo={maquina ? 'Editar máquina' : 'Agregar máquina'}>
      {abierto ? <Formulario maquina={maquina} hoy={hoy} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
