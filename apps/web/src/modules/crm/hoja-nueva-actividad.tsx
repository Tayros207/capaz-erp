import { useState } from 'react';
import { TIPOS_DE_ACTIVIDAD } from '@capaz/shared';
import { ZONA_POR_DEFECTO } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoTextarea } from '../../shared/ui/campo-textarea.tsx';
import { ChipsDeFiltro } from '../../shared/ui/chips-de-filtro.tsx';
import { HojaInferior } from '../../shared/ui/hoja-inferior.tsx';
import { crearActividad } from './api.ts';
import { useEscribir } from './acciones.ts';
import { ETIQUETA_DE_ACTIVIDAD, type TipoDeActividad } from './logica.ts';

const ASUNTO_SUGERIDO: Record<TipoDeActividad, string> = {
  llamada: 'Llamar para saber si acepta', mensaje: 'Escribirle por la cotización', reunion: 'Reunirnos', tarea: 'Preparar la cotización', nota: '',
};
const PLAZOS = [{ valor: '0', texto: 'Hoy' }, { valor: '1', texto: 'Mañana' }, { valor: '3', texto: 'En 3 días' }, { valor: '7', texto: 'En una semana' }];

/** El día de hoy (en la zona de la empresa) más `dias`. */
function enDias(dias: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_POR_DEFECTO }).format(new Date(Date.now() + dias * 86_400_000));
}

/** Anotar qué sigue con un cliente: tipo y fecha de un toque, y el asunto ya sugerido. */
export function HojaNuevaActividad({ oportunidadId, abierto, alCerrar }: { oportunidadId: string; abierto: boolean; alCerrar: () => void }) {
  const escribir = useEscribir();
  const [tipo, setTipo] = useState<TipoDeActividad>('llamada');
  const [asunto, setAsunto] = useState<string | null>(null);
  const [venceEl, setVenceEl] = useState(() => enDias(1));
  const [nota, setNota] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [enviando, setEnviando] = useState(false);
  const texto = asunto ?? ASUNTO_SUGERIDO[tipo];

  function cerrar() {
    setAsunto(null);
    setVenceEl(enDias(1));
    setNota('');
    setError(undefined);
    alCerrar();
  }

  async function guardar() {
    if (!texto.trim()) return setError('Escribe qué hay que hacer.');
    setEnviando(true);
    const r = await escribir(crearActividad({ oportunidadId, tipo, asunto: texto.trim(), venceEl: venceEl || null, nota: nota.trim() || null }), 'Anotado. Te saldrá en «Mi día».');
    setEnviando(false);
    if (r) cerrar();
  }

  return (
    <HojaInferior abierto={abierto} alCerrar={cerrar} titulo="¿Qué sigue con este cliente?">
      <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
        <ChipsDeFiltro etiqueta="Qué harás" valor={tipo} alCambiar={setTipo} opciones={TIPOS_DE_ACTIVIDAD.map((t) => ({ valor: t, texto: ETIQUETA_DE_ACTIVIDAD[t] }))} />
        <Campo etiqueta="En pocas palabras" value={texto} onChange={(e) => setAsunto(e.target.value)} error={error} maxLength={160} />
        <ChipsDeFiltro etiqueta="Cuándo" valor={PLAZOS.find((p) => enDias(Number(p.valor)) === venceEl)?.valor ?? ''} alCambiar={(v) => setVenceEl(enDias(Number(v)))} opciones={PLAZOS} />
        <Campo etiqueta="O elige la fecha" type="date" value={venceEl} onChange={(e) => setVenceEl(e.target.value)} />
        <CampoTextarea etiqueta="Nota (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} filas={2} />
        <Boton variante="primario" type="submit" cargando={enviando}>Anotar</Boton>
      </form>
    </HojaInferior>
  );
}
