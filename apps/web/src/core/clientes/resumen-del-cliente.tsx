import { useQuery } from '@tanstack/react-query';
import { Calculator, ClipboardList, FileText, HandCoins, MessageCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { enlaceDeWhatsapp, formatearSoles, type ClienteDto, type Yo } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { llamar } from '../../shared/api/herramientas.ts';
import { accesoA, puedeEscribirEn } from '../../shared/sesion/acceso.ts';
import { useYo } from '../../shared/sesion/use-yo.ts';
import { unir } from '../../shared/ui/unir.ts';
import { cuentaDe, mensajeDeSaldo, type Cuenta } from './resumen-logica.ts';

const BOTON = 'inline-flex min-h-(--alto-control) items-center gap-2 rounded-control border px-3.5 text-sm font-medium';
const SECUNDARIO = unir(BOTON, 'border-borde bg-superficie text-texto shadow-sutil hover:border-borde-fuerte hover:bg-superficie-alta');
const PRINCIPAL = unir(BOTON, 'border-transparent bg-accion text-accion-texto hover:brightness-110');

function useCuenta(clienteId: string, activo: boolean) {
  return useQuery({
    queryKey: ['registro', 'cliente', clienteId],
    enabled: activo,
    retry: false,
    queryFn: async () => cuentaDe(datosOError(await llamar('deudas_listar', { tipo: 'por_cobrar', estado: 'abiertas', contactoId: clienteId, limite: 100 })).items),
  }).data;
}

function usePedidosDe(clienteId: string, activo: boolean) {
  return useQuery({
    queryKey: ['ordenes', 'cliente', clienteId],
    enabled: activo,
    retry: false,
    queryFn: async () => datosOError(await llamar('pedidos_listar', { estado: 'todos', clienteId, limite: 5 })).items,
  }).data;
}

function Acciones({ yo, cliente, cuenta }: { yo: Yo; cliente: ClienteDto; cuenta: Cuenta | undefined }) {
  const escribe = (m: string) => puedeEscribirEn(yo, m);
  const whatsapp = enlaceDeWhatsapp(cliente.telefono, mensajeDeSaldo(cliente.nombre, cuenta ?? cuentaDe([])));
  const enlace = (a: string, icono: ReactNode, texto: string, clase = SECUNDARIO) => <Link to={a} className={clase}>{icono}{texto}</Link>;
  return (
    <div className="flex flex-wrap gap-2">
      {cuenta?.primera && escribe('registro') ? enlace(`/m/registro/deudas/${cuenta.primera}?nuevo=abono`, <HandCoins aria-hidden className="size-4" />, 'Cobrar', PRINCIPAL) : null}
      {escribe('ordenes') ? enlace(`/m/ordenes/nuevo?cliente=${cliente.id}`, <ClipboardList aria-hidden className="size-4" />, 'Nuevo pedido', cuenta?.primera ? SECUNDARIO : PRINCIPAL) : null}
      {escribe('cotizador') ? enlace('/m/cotizador', <Calculator aria-hidden className="size-4" />, 'Cotizar') : null}
      {whatsapp ? <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={SECUNDARIO}><MessageCircle aria-hidden className="size-4" />{cuenta?.debeCentimos ? 'Recordarle el saldo' : 'WhatsApp'}</a> : null}
      {cuenta && accesoA(yo, 'registro') ? enlace(`/m/registro/estado-de-cuenta/${cliente.id}`, <FileText aria-hidden className="size-4" />, 'Estado de cuenta') : null}
    </div>
  );
}

/** Arriba en la ficha: cuánto debe, qué se le hizo y qué hacer con él ahora. */
export function ResumenDelCliente({ cliente }: { cliente: ClienteDto }) {
  const yo = useYo();
  const cuenta = useCuenta(cliente.id, !!yo && accesoA(yo, 'registro') !== null);
  const pedidos = usePedidosDe(cliente.id, !!yo && accesoA(yo, 'ordenes') !== null);
  if (!yo || cliente.archivadoEn !== null) return null;
  // A quien está marcado como proveedor solo se le muestra si de verdad te debe o te encargó algo.
  if (cliente.tipo === 'proveedor' && !cuenta?.debeCentimos && !pedidos?.length) return null;
  return (
    <section aria-label="Resumen del cliente" className="flex flex-col gap-4 rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      {cuenta ? (
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className={unir('font-titulo text-3xl font-semibold tabular-nums', cuenta.vencidoCentimos > 0 ? 'text-peligro' : cuenta.debeCentimos > 0 ? 'text-aviso' : 'text-exito')}>{cuenta.debeCentimos > 0 ? `Te debe ${formatearSoles(cuenta.debeCentimos)}` : 'No te debe nada'}</span>
          {cuenta.vencidoCentimos > 0 ? <span className="text-sm text-texto-suave">{formatearSoles(cuenta.vencidoCentimos)} ya vencido</span> : null}
        </p>
      ) : null}
      <Acciones yo={yo} cliente={cliente} cuenta={cuenta} />
      {pedidos && pedidos.length > 0 ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-sm font-medium text-texto-suave">Últimos pedidos</h2>
          <ul className="flex list-none flex-col divide-y divide-borde p-0">
            {pedidos.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-3 py-2">
                <Link to={`/m/ordenes/${p.id}`} className="flex min-w-0 flex-col hover:text-accion hover:underline">
                  <span className="font-medium text-texto">{p.codigo}</span>
                  <span className="text-xs text-texto-suave">{p.fecha.split('-').reverse().join('/')}</span>
                </Link>
                <span className="text-sm text-texto-suave tabular-nums">{formatearSoles(p.totalCentimos)}</span>
                {puedeEscribirEn(yo, 'ordenes') ? <Link to={`/m/ordenes/nuevo?copiar=${p.id}`} className="inline-flex min-h-(--alto-control) items-center text-sm font-medium text-accion hover:underline">Repetir</Link> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
