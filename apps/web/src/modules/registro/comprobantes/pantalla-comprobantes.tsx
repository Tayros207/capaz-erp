import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { ComprobanteDto } from '@capaz/shared';
import { accesoA } from '../../../shared/sesion/acceso.ts';
import { puede } from '../../../shared/sesion/sesion.ts';
import { useYo } from '../../../shared/sesion/use-yo.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { EncabezadoDePagina } from '../../../shared/ui/datos/encabezado-de-pagina.tsx';
import { Pestanas } from '../../../shared/ui/datos/pestanas.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { usePuedeEditar } from '../use-registro.ts';
import { describirPolitica } from '../politica-fiscal/logica.ts';
import { usePoliticaFiscal } from '../politica-fiscal/usar-politica.ts';
import { cargarComprobantes } from './cargar.ts';
import { claveDeComprobantes, refrescarComprobantes } from './claves.ts';
import { ComparacionDelMes } from './comparacion-del-mes.tsx';
import { HojaDeLaCompra } from './compra/hoja-de-la-compra.tsx';
import { admiteEnlaces } from './compra/logica-de-la-compra.ts';
import { DialogoDeAnulacion } from './dialogo-anular.tsx';
import type { FormularioDeComprobante } from './formulario-comprobante.ts';
import { HojaDeComprobante } from './hoja-comprobante.tsx';
import { estadoDeFacturasDeCompras, mesDeHoy, mesValido } from './logica.ts';
import { PestanaDeCompras } from './pestana-de-compras.tsx';
import { PestanaDeVentas } from './pestana-de-ventas.tsx';

// «Comprobantes»: aquí se anotan las facturas y boletas, de compra y de venta. Es el único lugar donde se escriben.
// La declaración del mes (Para tu contador) solo los lee y calcula; cómo declara la empresa se cambia en Ajustes › Comprobantes.

export function PantallaComprobantes() {
  const yo = useYo();
  const ve = !!yo && accesoA(yo, 'registro') !== null;
  const puedeEditar = usePuedeEditar();
  const puedeAnular = usePuedeEditar('registro:anular');
  const { politica } = usePoliticaFiscal();
  // Un aviso puede abrir la pantalla en un mes y una pestaña: `?mes=2026-12&ver=ventas`.
  const [pedido] = useSearchParams();
  const [mes, setMes] = useState(() => (mesValido(pedido.get('mes') ?? '') ? pedido.get('mes')! : mesDeHoy()));
  const [activa, setActiva] = useState(pedido.get('ver') === 'ventas' ? 'ventas' : 'compras');
  const [hoja, setHoja] = useState<FormularioDeComprobante | null>(null);
  const [porAnular, setPorAnular] = useState<ComprobanteDto | null>(null);
  const [compra, setCompra] = useState<ComprobanteDto | null>(null);
  const q = useQuery({ queryKey: claveDeComprobantes(mes), queryFn: () => cargarComprobantes(mes, yo!), enabled: ve && !!yo && mesValido(mes) });
  if (!ve) return <EstadoVacio titulo="No tienes acceso a Finanzas" descripcion="Pide a quien administra tu empresa el permiso." icono="aviso" />;
  const extras = q.data;
  const refrescar = () => void refrescarComprobantes();
  /** Tras anotar una sola compra se sigue con su almacén y su pago; con varias, cada una se completa desde la lista. */
  const seguir = (anotados: readonly ComprobanteDto[]) => {
    refrescar();
    const [unica] = anotados;
    if (anotados.length === 1 && unica && admiteEnlaces(unica)) setCompra(unica);
  };
  const comun = { mes, politica, puedeEditar, puedeAnular: puedeAnular && !!yo && puede(yo, 'registro:anular'), alAbrirHoja: setHoja, alAnular: setPorAnular, alAnotar: seguir };
  return (
    <div className="@container mx-auto flex max-w-7xl flex-col gap-4">
      <EncabezadoDePagina titulo="Comprobantes" />
      <p className="text-sm text-texto-suave">Anota aquí las facturas y boletas de tu hoja. Capaz no emite nada: el comprobante ya existe en tu facturador o en SUNAT. {describirPolitica(politica)}.{' '}
        <Link to="/m/registro/ajustes" className="font-medium text-accion underline">Cambiar cómo declara tu empresa</Link>
      </p>
      <div className="max-w-xs"><Campo etiqueta="Mes que declaras" type="month" value={mes} onChange={(e) => setMes(e.target.value)} ayuda="Las compras de un mes anterior que llegaron tarde se anotan aquí con su fecha real." /></div>
      {q.isPending ? <div aria-busy="true" aria-label="Cargando el mes" className="flex flex-col gap-2"><Esqueleto className="h-24" /><Esqueleto className="h-24" /></div> : null}
      {q.isError ? <EstadoVacio titulo="No pudimos cargar los comprobantes" descripcion={q.error.message} icono="caja" accion={<Boton onClick={() => void q.refetch()}>Reintentar</Boton>} /> : null}
      {extras && !extras.comprobantes ? <p role="alert" className="text-sm text-aviso">No se pudieron leer los comprobantes. {extras.avisos.join(' ')}</p> : null}
      {extras?.comprobantes ? (
        <div className="grid grid-cols-1 gap-4 @4xl:grid-cols-[minmax(0,1fr)_18rem] @4xl:items-start">
          <div className="min-w-0">
            <Pestanas
              etiqueta="Comprobantes" activa={activa} onCambio={setActiva}
              pestanas={[
                { id: 'compras', etiqueta: 'Compras', contenido: <PestanaDeCompras {...comun} extras={extras} facturas={estadoDeFacturasDeCompras(yo, extras.facturas)} /> },
                { id: 'ventas', etiqueta: 'Ventas', contenido: <PestanaDeVentas {...comun} extras={extras} /> },
              ]}
            />
          </div>
          <div className="order-first @4xl:order-none @4xl:sticky @4xl:top-4">
            <ComparacionDelMes mes={mes} extras={extras} facturas={estadoDeFacturasDeCompras(yo, extras.facturas)} />
          </div>
        </div>
      ) : null}
      <p className="text-sm text-texto-suave">¿Quieres ver cuánto va de IGV y renta? Mira <Link to={`/tributos?mes=${mes}`} className="font-medium text-accion underline">Tributos</Link>. El Excel para tu contador se descarga en <Link to="/contador" className="font-medium text-accion underline">Para tu contador</Link>.</p>
      <DialogoDeAnulacion comprobante={porAnular} alAnular={refrescar} alCerrar={() => setPorAnular(null)} />
      <HojaDeComprobante inicial={hoja} mesesParaUsarCredito={politica.mesesParaUsarCredito} regimen={politica.regimen} alCerrar={() => setHoja(null)} alGuardar={(c) => { setHoja(null); seguir([c]); }} />
      <HojaDeLaCompra comprobante={compra} alCerrar={() => setCompra(null)} />
    </div>
  );
}
