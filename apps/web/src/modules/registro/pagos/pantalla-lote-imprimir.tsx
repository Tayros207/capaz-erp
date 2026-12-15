import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import type { ExportacionDeLoteDto } from '@capaz/shared';
import { BarraDeImpresion, VistaPreviaDeHoja } from '../../../shared/impresion/hoja-imprimible.tsx';
import { normalizarEmpresa } from '../../../shared/impresion/logica-impresion.ts';
import { useDatosDeEmpresaParaImprimir } from '../../../shared/impresion/usar-datos-de-empresa.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { AvisoDeEmpresa } from '../pantalla-recibo.tsx';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { exportarLote } from './api.ts';
import { DocumentoDeLote } from './documento-de-lote.tsx';
import { totalDeLaVista } from './logica-lotes.ts';
import { useNombreDePersona, usePermisosDePagos } from './use-pagos.ts';

function Documento({ exportacion, alVolver }: { exportacion: ExportacionDeLoteDto; alVolver: () => void }) {
  const { datos } = useDatosDeEmpresaParaImprimir();
  const nombre = useNombreDePersona();
  const empresa = normalizarEmpresa(datos);
  const cuadra = totalDeLaVista(exportacion.imprimible).cuadra;
  return (
    <div className="flex flex-col">
      <BarraDeImpresion onVolver={alVolver} etiquetaVolver="Volver al lote" />
      <AvisoDeEmpresa razonSocial={empresa.razonSocial} ruc={empresa.ruc} />
      {cuadra ? (
        <VistaPreviaDeHoja><DocumentoDeLote exportacion={exportacion} empresa={datos} nombre={nombre} /></VistaPreviaDeHoja>
      ) : (
        <EstadoVacio titulo="Los montos no cuadran" descripcion="La suma de los pagos no coincide con el total del lote. No imprimas esta hoja; vuelve a abrir el lote o avisa a soporte." icono="caja" />
      )}
    </div>
  );
}

/**
 * `/m/registro/pagos/lotes/:id/imprimir`. La vista lleva los números de cuenta completos, así que se pide al servidor como una
 * exportación (acción crítica: pide confirmación y queda registrada). Los datos viven solo en esta pantalla: no se guardan en la caché.
 */
export function PantallaLoteImprimir() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const permisos = usePermisosDePagos();
  const [exportacion, setExportacion] = useState<ExportacionDeLoteDto | null>(null);
  const [pidiendo, setPidiendo] = useState(false);
  const volver = () => void navegar(`/m/registro/pagos/lotes/${id}`);

  async function generar() {
    setPidiendo(true);
    const hecho = await aplicarAccion(exportarLote(id));
    setPidiendo(false);
    if (hecho) setExportacion(hecho.datos);
  }

  if (exportacion) return <Documento exportacion={exportacion} alVolver={volver} />;
  if (!permisos.ejecutar) return <EstadoVacio titulo="Sin permiso para esta vista" descripcion="La vista imprimible lleva números de cuenta completos y solo la ve quien paga los lotes." icono="caja" accion={<Link to={`/m/registro/pagos/lotes/${id}`} className="font-medium text-accion underline">Volver al lote</Link>} />;
  return (
    <EstadoVacio
      titulo="Vista imprimible del lote"
      descripcion="Esta hoja lleva el número completo de cada cuenta. Al generarla queda registrado quién la sacó y cuándo, igual que al exportar el CSV."
      icono="caja"
      accion={
        <div className="flex flex-col items-center gap-3">
          <Boton variante="primario" tamano="grande" cargando={pidiendo} onClick={() => void generar()}>Generar la vista imprimible</Boton>
          <Link to={`/m/registro/pagos/lotes/${id}`} className="font-medium text-accion underline">Volver al lote</Link>
        </div>
      }
    />
  );
}
