import { useState } from 'react';
import type { ApunteDto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { HojaDeApunte } from './hoja-de-apunte.tsx';
import { lunesDe } from './logica-semana.ts';
import { puedeArchivarApunte, soloMias as filtrarMias, type TarjetaDeTrabajo } from './logica-tarjetas.ts';
import { NavegacionDeAgenda } from './navegacion-de-agenda.tsx';
import { useEquipo } from './use-equipo.ts';
import { useHoyDeLaEmpresa, useTableroDeTrabajo, type VistaDeTrabajo } from './use-tablero-de-trabajo.ts';
import { VistaHoy } from './vista-hoy.tsx';
import { VistaSemana } from './vista-semana.tsx';
import { VistaSinFecha } from './vista-sin-fecha.tsx';

type Datos = ReturnType<typeof useTableroDeTrabajo>;

/** El aviso de que los apuntes son de toda la empresa: siempre a la vista, sin estorbar. */
function AvisoDePrivacidad() {
  return <p className="text-sm text-texto-suave">Todos en la empresa ven estos apuntes. No anotes claves ni datos bancarios.</p>;
}

function Estados({ datos }: { datos: Datos }) {
  return (
    <>
      {datos.errorDeApuntes ? <p role="alert" className="text-sm text-peligro">No pudimos cargar los apuntes: {datos.errorDeApuntes.message}</p> : null}
      {datos.sinCargar.length > 0 ? <p role="alert" className="text-sm text-aviso">No pudimos cargar {datos.sinCargar.join(' ni ')}.</p> : null}
      {datos.hayMas ? <p role="status" className="text-sm text-texto-suave">Hay más de lo que cabe aquí: puede faltar algo.</p> : null}
    </>
  );
}

function Filtro({ activo, alCambiar }: { activo: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <button
      type="button" aria-pressed={activo} onClick={() => alCambiar(!activo)}
      className={`inline-flex min-h-(--alto-control) w-fit cursor-pointer items-center rounded-full border px-3.5 text-sm font-medium transition-colors ${activo ? 'border-accion bg-accion text-accion-texto' : 'border-borde bg-superficie text-texto hover:border-borde-fuerte hover:bg-superficie-alta'}`}
    >
      Mis cosas
    </button>
  );
}

type PropsDeVista = { vista: VistaDeTrabajo; hoy: string; lunes: string; setLunes: (l: string) => void; tarjetas: TarjetaDeTrabajo[]; datos: Datos; soloMias: boolean; abrir: (a: ApunteDto) => void };

function Contenido({ vista, hoy, lunes, setLunes, tarjetas, datos, soloMias, abrir }: PropsDeVista) {
  const comunes = { tarjetas, hoy, puedeEditar: datos.puedeEditar, alAbrir: abrir, ...(soloMias && datos.yo && { responsableDeAlta: datos.yo.usuarioId }) };
  if (vista === 'hoy') return <VistaHoy {...comunes} soloMias={soloMias} />;
  if (vista === 'semana') return <VistaSemana {...comunes} lunes={lunes} alCambiarSemana={setLunes} />;
  return <VistaSinFecha {...comunes} soloMias={soloMias} />;
}

/**
 * El tablero de trabajo: lo que el ERP ya sabe (entregas, cobros, pagos, llamadas) y los apuntes propios, por día. Tres vistas:
 * Hoy, Semana y Sin fecha. Se actualiza solo cada pocos segundos y al volver a la pestaña.
 */
export function PantallaTableroDeTrabajo({ vista }: { vista: VistaDeTrabajo }) {
  const hoy = useHoyDeLaEmpresa();
  const [lunesElegido, setLunes] = useState<string | null>(null);
  const [soloMias, setSoloMias] = useState(false);
  const [abierto, setAbierto] = useState<ApunteDto | null>(null);
  const equipo = useEquipo();
  const lunes = lunesElegido ?? (hoy ? lunesDe(hoy) : '');
  const datos = useTableroDeTrabajo(vista, hoy, lunes);
  const tarjetas = soloMias && datos.yo ? filtrarMias(datos.tarjetas, datos.yo.usuarioId) : datos.tarjetas;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <EncabezadoDePagina titulo="Agenda" />
      <NavegacionDeAgenda />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Filtro activo={soloMias} alCambiar={setSoloMias} />
        <AvisoDePrivacidad />
      </div>
      <Estados datos={datos} />
      {datos.cargando || !hoy ? (
        <div aria-busy="true" aria-label="Cargando la agenda" className="flex flex-col gap-2"><Esqueleto className="h-12" /><Esqueleto className="h-12" /><Esqueleto className="h-12" /></div>
      ) : datos.errorDeApuntes && datos.tarjetas.length === 0 ? (
        <EstadoVacio titulo="No pudimos cargar la agenda" icono="caja" accion={<Boton onClick={datos.reintentar}>Reintentar</Boton>} />
      ) : (
        <Contenido vista={vista} hoy={hoy} lunes={lunes} setLunes={setLunes} tarjetas={tarjetas} datos={datos} soloMias={soloMias} abrir={setAbierto} />
      )}
      <HojaDeApunte
        apunte={abierto} equipo={equipo} puedeEditar={datos.puedeEditar} puedeArchivar={datos.puedeEditar && !!abierto && !!datos.yo && puedeArchivarApunte(abierto, datos.yo)} alCerrar={() => setAbierto(null)}
      />
    </div>
  );
}
