import { useState } from 'react';
import { puede } from '../../shared/sesion/sesion.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { exportarPanel } from './api.ts';
import { diaEnZona, errorDeRango, nombreDeArchivoSeguro, periodoDe, textoDelPeriodo, type Preset, type RangoDeDias } from './logica.ts';
import { veDinero, vePedidos } from './resumen-logica.ts';
import { ResumenDeDinero, ResumenDePedidos } from './resumen.tsx';
import { SelectorDePeriodo } from './selector-de-periodo.tsx';
import { TodasLasCifras } from './todas-las-cifras.tsx';

/** El generador de Excel se descarga recién al pedir el archivo. */
async function descargarExcel(nombre: string, csv: string, empresa: string, periodo: RangoDeDias): Promise<void> {
  const [{ descargarLibro }, { hojasDeIndicadores }] = await Promise.all([import('../../shared/formato/xlsx/libro.ts'), import('./hojas.ts')]);
  descargarLibro(nombreDeArchivoSeguro(nombre.replace(/\.csv$/, '.xlsx')), hojasDeIndicadores(csv, empresa, periodo));
}

/** Reportes por período: primero cómo te fue (dinero y pedidos); debajo, las cifras de cada módulo y su descarga en Excel. */
export function PantallaIndicadores() {
  const yo = useYo();
  const [hoy] = useState(() => diaEnZona(new Date()));
  const [preset, setPreset] = useState<Preset>('mes');
  const [rango, setRango] = useState<RangoDeDias>({ desde: hoy, hasta: hoy });
  const [exportando, setExportando] = useState(false);

  const periodo = periodoDe(preset, hoy, rango);
  const error = preset === 'rango' ? errorDeRango(periodo) : null;
  const puedeExportar = !!yo && puede(yo, 'reportes:exportar');

  async function exportar() {
    setExportando(true);
    const r = await exportarPanel(periodo);
    if (r.ok && 'datos' in r) {
      try {
        await descargarExcel(r.datos.nombreDeArchivo, r.datos.contenido, yo?.empresa?.nombre ?? '', periodo);
        notificar(`${r.datos.filas} indicadores descargados.`, 'exito');
      } catch {
        notificar('No pudimos preparar el Excel. Vuelve a intentarlo.', 'error');
      }
    } else if ('error' in r) notificar(r.error.mensaje, 'error');
    setExportando(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo="Reportes"
        accionPrincipal={puedeExportar ? <Boton variante="primario" cargando={exportando} disabled={error !== null} onClick={() => void exportar()}>Descargar Excel</Boton> : undefined}
      />
      <SelectorDePeriodo preset={preset} rango={rango} hoy={hoy} error={error} alElegir={setPreset} alCambiarRango={setRango} />
      {error === null ? <p className="text-sm text-texto-suave">Período: {textoDelPeriodo(periodo)}</p> : null}
      {error !== null ? null : (
        <>
          {veDinero(yo) ? <ResumenDeDinero periodo={periodo} /> : null}
          {vePedidos(yo) ? <ResumenDePedidos periodo={periodo} /> : null}
          <TodasLasCifras periodo={periodo} abiertas={!veDinero(yo) && !vePedidos(yo)} puedeExportar={puedeExportar} />
        </>
      )}
    </div>
  );
}
