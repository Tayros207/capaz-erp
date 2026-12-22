import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router';
import { datosOError } from '../../shared/api/consultas.ts';
import { BarraDeImpresion, VistaPreviaDeHoja } from '../../shared/impresion/hoja-imprimible.tsx';
import { useDatosDeEmpresaParaImprimir } from '../../shared/impresion/usar-datos-de-empresa.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { usePermisosDePersonal } from './acciones.ts';
import { verPago } from './api-pagos.ts';
import { CLAVE_PERSONAL } from './claves.ts';
import { HojaDeConstanciaDePago } from './hoja-de-constancia-de-pago.tsx';
import { Cargando } from './marco.tsx';

const VOLVER = '/m/personal/pagos?ver=historial';

/** `/m/personal/pagos/:id/constancia`: la constancia de un pago ya pagado, lista para imprimir, guardar o enviar como imagen. */
export function PantallaConstanciaDePago() {
  const { id = '' } = useParams();
  const navegar = useNavigate();
  const { pagos } = usePermisosDePersonal();
  const { datos } = useDatosDeEmpresaParaImprimir();
  const consulta = useQuery({ queryKey: [...CLAVE_PERSONAL, 'pagos', 'uno', id], queryFn: async () => datosOError(await verPago(id)), enabled: pagos });
  const volver = <Boton onClick={() => void navegar(VOLVER)}>Volver a Pagos</Boton>;
  if (!pagos) return <EstadoVacio titulo="Los pagos los ve solo la administración" descripcion="Lo que gana cada persona y sus pagos solo los ven el dueño y los administradores de la empresa." icono="aviso" />;
  if (consulta.isPending) return <Cargando etiqueta="Cargando constancia" />;
  if (consulta.isError) return <EstadoVacio titulo="No pudimos abrir la constancia" descripcion={consulta.error.message} icono="cobro" accion={volver} />;
  if (!consulta.data.codigo) return <EstadoVacio titulo="Este pago todavía no se paga" descripcion="La constancia sale cuando lo marcas como pagado." icono="cobro" accion={volver} />;
  return (
    <div className="flex flex-col">
      <BarraDeImpresion onVolver={() => void navegar(VOLVER)} etiquetaVolver="Volver a Pagos" />
      <VistaPreviaDeHoja>
        <HojaDeConstanciaDePago pago={consulta.data} datos={datos} />
      </VistaPreviaDeHoja>
    </div>
  );
}
