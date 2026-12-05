import { useState } from 'react';
import { MAX_CARACTERES_DE_ARCHIVO, MAX_FILAS_EXPORTAR, MAX_FILAS_IMPORTAR, type EntidadDeIntercambio } from '@capaz/shared';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { exportarCsv } from './api.ts';
import { PanelDeImportacion } from './panel-de-importacion.tsx';
import { SelectorDeEntidad, type Separador } from './selector-de-entidad.tsx';
import { nombreDeArchivoSeguro } from './logica.ts';
import { descargarTexto } from './navegador.ts';

type Formato = 'excel' | 'csv';

/** El generador de Excel se descarga recién al pedir el archivo. */
async function descargarExcel(nombre: string, entidad: EntidadDeIntercambio, csv: string, empresa: string): Promise<void> {
  const [{ descargarLibro }, { hojasDeExportacion }] = await Promise.all([import('../../shared/formato/xlsx/libro.ts'), import('./hojas.ts')]);
  descargarLibro(nombre.replace(/\.csv$/, '.xlsx'), hojasDeExportacion(entidad, csv, empresa));
}

function PanelDeExportacion() {
  const [entidad, setEntidad] = useState<EntidadDeIntercambio>('clientes');
  const [separador, setSeparador] = useState<Separador>(',');
  const [archivados, setArchivados] = useState(false);
  const [ocupado, setOcupado] = useState<Formato | null>(null);
  const [aviso, setAviso] = useState<string | undefined>();
  const empresa = useYo()?.empresa?.nombre ?? '';

  async function exportar(formato: Formato) {
    setOcupado(formato);
    setAviso(undefined);
    // El Excel se arma a partir del mismo archivo, siempre separado por comas.
    const r = await exportarCsv({ entidad, separador: formato === 'excel' ? ',' : separador, incluirArchivados: archivados });
    if (r.ok && 'datos' in r) {
      const nombre = nombreDeArchivoSeguro(r.datos.nombreDeArchivo);
      try {
        if (formato === 'excel') await descargarExcel(nombre, entidad, r.datos.contenido, empresa);
        else descargarTexto(nombre, r.datos.contenido);
        notificar(`${r.datos.filas} filas exportadas.`, 'exito');
        if (r.datos.truncado) setAviso(`Había más de ${MAX_FILAS_EXPORTAR.toLocaleString('es-PE')} filas: solo se exportaron las primeras.`);
      } catch {
        setAviso('No pudimos preparar el Excel. Vuelve a intentarlo.');
      }
    } else if ('error' in r) setAviso(r.error.mensaje);
    setOcupado(null);
  }

  return (
    <section aria-labelledby="titulo-exportar" className="flex flex-col gap-3 rounded-tarjeta border border-borde bg-superficie p-4">
      <h2 id="titulo-exportar" className="font-titulo text-lg font-semibold">Exportar</h2>
      <p className="text-texto-suave">El Excel sale ordenado, para leerlo o imprimirlo. El CSV sirve para volver a importar los datos o pasarlos a otro programa. Hasta {MAX_FILAS_EXPORTAR.toLocaleString('es-PE')} filas.</p>
      <fieldset disabled={ocupado !== null} className="grid gap-3 sm:grid-cols-3">
        <SelectorDeEntidad valor={entidad} alCambiar={setEntidad} />
        <CampoSelect etiqueta="Separador (solo CSV)" value={separador} onChange={(e) => setSeparador(e.target.value as Separador)}>
          <option value=",">Coma (,)</option>
          <option value=";">Punto y coma (;) · Excel en español</option>
        </CampoSelect>
        <CampoSelect etiqueta="Archivados" value={archivados ? 'si' : 'no'} onChange={(e) => setArchivados(e.target.value === 'si')}>
          <option value="no">No incluir</option>
          <option value="si">Incluir</option>
        </CampoSelect>
      </fieldset>
      {aviso ? <p role="alert" className="text-sm font-medium text-aviso">{aviso}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Boton variante="primario" cargando={ocupado === 'excel'} disabled={ocupado !== null} onClick={() => void exportar('excel')}>Descargar Excel</Boton>
        <Boton cargando={ocupado === 'csv'} disabled={ocupado !== null} onClick={() => void exportar('csv')}>Descargar CSV</Boton>
      </div>
    </section>
  );
}

export function SeccionIntercambio({ puedeImportar, puedeExportar }: { puedeImportar: boolean; puedeExportar: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto-suave">
        Límites de la importación: {MAX_FILAS_IMPORTAR.toLocaleString('es-PE')} filas y {MAX_CARACTERES_DE_ARCHIVO.toLocaleString('es-PE')} caracteres por archivo. Si tienes más, divídelo en partes.
      </p>
      {puedeImportar ? <PanelDeImportacion /> : <p className="text-texto-suave">No tienes permiso para importar datos.</p>}
      {puedeExportar ? <PanelDeExportacion /> : <p className="text-texto-suave">No tienes permiso para exportar datos.</p>}
    </div>
  );
}

