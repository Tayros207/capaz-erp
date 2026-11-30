import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { Yo } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { accesoA } from '../../shared/sesion/acceso.ts';
import { unir } from '../../shared/ui/unir.ts';
import { CLIENTES_DE_UNA_EMPRESA_EN_MARCHA, mostrarPrimerosPasos, pasosDe, yaEstaEnMarcha, type ClaveDePaso, type Conteos, type PrimerPaso } from './primeros-pasos-logica.ts';

const CONSULTAS: Record<ClaveDePaso, () => Promise<number>> = {
  empresa: async () => (datosOError(await llamar('empresa_ver_configuracion', {})).razonSocial?.trim() ? 1 : 0),
  producto: async () => datosOError(await llamar('productos_listar', { estado: 'todos', limite: 1 })).items.length,
  cliente: async () => datosOError(await llamar('clientes_listar', { estado: 'todos', limite: CLIENTES_DE_UNA_EMPRESA_EN_MARCHA })).items.length,
  pedido: async () => datosOError(await llamar('pedidos_listar', { estado: 'todos', limite: 1 })).items.length,
};

/** `undefined` mientras no se sabe (o si no se pudo preguntar). La empresa va en la clave: al cambiar de empresa no se limpia la caché. */
function useConteo(empresaId: string, clave: ClaveDePaso, activo: boolean): number | undefined {
  return useQuery({ queryKey: ['primeros-pasos', empresaId, clave], queryFn: CONSULTAS[clave], enabled: activo, retry: false }).data;
}

function leerOculto(clave: string): boolean {
  try {
    return localStorage.getItem(clave) === '1';
  } catch {
    return false;
  }
}

function Paso({ paso, numero, hecho, toca }: { paso: PrimerPaso; numero: number; hecho: boolean; toca: boolean }) {
  return (
    <li className="flex flex-wrap items-center gap-3">
      <span aria-hidden="true" className={unir('grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold', hecho ? 'bg-exito text-texto-inverso' : toca ? 'bg-accion text-accion-texto' : 'border-2 border-borde-fuerte text-texto-suave')}>
        {hecho ? <Check className="size-4" /> : numero}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-snug">
        <span className={unir('font-semibold', hecho ? 'text-texto-suave line-through' : 'text-texto')}>{paso.titulo}<span className="sr-only">{hecho ? ' (hecho)' : ' (pendiente)'}</span></span>
        {hecho ? null : <span className="text-sm text-texto-suave">{paso.texto}</span>}
      </span>
      {hecho ? null : (
        <Link to={paso.ruta} className={unir('inline-flex min-h-(--alto-control) items-center rounded-control border px-3.5 text-sm font-medium', toca ? 'border-transparent bg-accion text-accion-texto hover:brightness-110' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte')}>
          {paso.boton}
        </Link>
      )}
    </li>
  );
}

function recordarOculto(clave: string) {
  try {
    localStorage.setItem(clave, '1');
  } catch {
    // sin almacenamiento no se recuerda
  }
}

/** Cuánto hay hecho; se deja de preguntar en este navegador cuando la guía se cierra o la empresa ya está en marcha. */
function useAvance(yo: Yo, pasos: readonly PrimerPaso[]) {
  const empresaId = yo.empresa?.id ?? '';
  const clave = `capaz-primeros-pasos-${empresaId}`;
  const [oculto, setOculto] = useState(() => leerOculto(clave));
  const miraPedidos = accesoA(yo, 'ordenes') !== null;
  const activo = !oculto && pasos.length > 0;
  const pedir = (c: ClaveDePaso) => activo && pasos.some((p) => p.clave === c);
  const conteos: Conteos = {
    empresa: useConteo(empresaId, 'empresa', pedir('empresa')),
    producto: useConteo(empresaId, 'producto', pedir('producto')),
    cliente: useConteo(empresaId, 'cliente', activo),
    pedido: useConteo(empresaId, 'pedido', activo && miraPedidos),
  };
  const enMarcha = yaEstaEnMarcha(conteos);
  useEffect(() => {
    if (enMarcha) recordarOculto(clave);
  }, [enMarcha, clave]);
  const cerrar = () => { recordarOculto(clave); setOculto(true); };
  return { conteos, visible: !oculto && mostrarPrimerosPasos(pasos, conteos, miraPedidos), cerrar };
}

/** Guía de arranque: aparece en una empresa nueva y desaparece sola cuando ya hay con qué trabajar (o si se cierra). */
export function PrimerosPasos({ yo }: { yo: Yo }) {
  const pasos = pasosDe(yo);
  const { conteos, visible, cerrar } = useAvance(yo, pasos);
  if (!visible) return null;
  const hecho = (p: PrimerPaso) => (conteos[p.clave] ?? 0) > 0;
  const siguiente = pasos.find((p) => !hecho(p))?.clave;
  return (
    <section aria-labelledby="primeros-pasos" className="flex flex-col gap-4 rounded-tarjeta border-2 border-accion/35 bg-accion/[0.05] p-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <h2 id="primeros-pasos" className="font-titulo text-lg font-semibold text-texto">Primeros pasos</h2>
          <p className="text-sm text-texto-suave">{pasos.filter(hecho).length} de {pasos.length} listos. Empieza por el que está marcado.</p>
        </div>
        <button type="button" aria-label="Cerrar los primeros pasos" onClick={cerrar} className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-control text-texto-suave hover:bg-superficie hover:text-texto">
          <X aria-hidden className="size-4" />
        </button>
      </header>
      <ol className="flex flex-col gap-3">
        {pasos.map((p, i) => <Paso key={p.clave} paso={p} numero={i + 1} hecho={hecho(p)} toca={p.clave === siguiente} />)}
      </ol>
    </section>
  );
}
