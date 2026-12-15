import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { formatearSoles, type DeudaConAbonosDto } from '@capaz/shared';
import { datosOError } from '../../shared/api/consultas.ts';
import { formatearFechaHora } from '../../shared/formato/fechas.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { MenuDeAcciones } from '../../shared/ui/datos/menu-de-acciones.tsx';
import { Cifra, GrupoDeCifras } from '../../shared/ui/cifra.tsx';
import { BarraDeEstado } from '../../shared/ui/datos/barra-de-estado.tsx';
import { EncabezadoDePagina } from '../../shared/ui/datos/encabezado-de-pagina.tsx';
import { EstadoVacio } from '../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../shared/ui/esqueleto.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { useAbrirPorEnlace } from '../../shared/rutas/use-abrir-por-enlace.ts';
import { SiguientePaso } from '../../shared/ui/siguiente-paso.tsx';
import { anularDeuda, verDeuda } from './api.ts';
import { queSigueDeLaDeuda } from './que-sigue.ts';
import { resolverAccion } from './acciones.ts';
import { CLAVE_REGISTRO } from './claves.ts';
import { HojaDeAbono } from './hoja-abono.tsx';
import { HojaParaAnularTodo } from './hoja-anular-todo.tsx';
import { HojaDeDeuda } from './hoja-deuda.tsx';
import { HojaMotivo } from './hoja-motivo.tsx';
import { HojaProgramarPago } from './pagos/hoja-programar-pago.tsx';
import { aDeudaParaPagar } from './pagos/logica-programar.ts';
import { usePermisosDePagos } from './pagos/use-pagos.ts';
import { HistoriaDeLaDeuda } from './historia-de-la-deuda.tsx';
import { SeccionDeConstancia } from './seccion-de-constancia.tsx';
import { estaAbierta, formatearDia, PASOS_DE_DEUDA, pasoDeDeuda, textoDeEstadoDeDeuda, TITULO_DE_DEUDAS, tonoDeEstadoDeDeuda } from './logica.ts';
import { useCuentas, usePuedeEditar } from './use-registro.ts';
import { useDeudasConTrabajo } from './use-trabajos.ts';

function Dato({ nombre, children }: { nombre: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm text-texto-suave">{nombre}</dt>
      <dd className="font-medium break-words">{children}</dd>
    </div>
  );
}

function QueSigueDeLaDeuda({ d, alAbonar }: { d: DeudaConAbonosDto; alAbonar: (() => void) | null }) {
  const q = queSigueDeLaDeuda(d);
  return (
    <SiguientePaso tono={q.tono} titulo={q.titulo} texto={q.texto}>
      {alAbonar ? <Boton variante="primario" tamano="grande" onClick={alAbonar}>Registrar abono</Boton> : null}
    </SiguientePaso>
  );
}

function Contenido({ d }: { d: DeudaConAbonosDto }) {
  const cuentas = useCuentas();
  const puedeEditar = usePuedeEditar('registro:editar');
  const puedeAnular = usePuedeEditar('registro:anular');
  const [hoja, setHoja] = useState<'abono' | 'editar' | 'anular' | 'todo' | 'pago' | null>(null);
  const abierta = estaAbierta(d);
  const puedeProgramar = usePermisosDePagos().programar && d.tipo === 'por_pagar' && abierta;
  // Con pagos vigentes, anular la deuda sola no se puede: se ofrece «Anular todo».
  const conPagos = d.estado !== 'anulada' && d.abonos.some((a) => a.estado === 'activo');
  // Para mostrar, con el trabajo del pedido; las hojas de editar y abonar siguen con la deuda tal como está anotada.
  const [vista = d] = useDeudasConTrabajo([d]);
  const paso = pasoDeDeuda(d.estado);
  // «Cobrar» desde un pedido o desde la lista llega con `?nuevo=abono`. Espera a las cuentas: la hoja elige la principal al montarse.
  useAbrirPorEnlace(['abono'], abierta && puedeEditar && !cuentas.isPending, () => setHoja('abono'));

  return (
    <div className="flex flex-col gap-4">
      <EncabezadoDePagina
        titulo={`${TITULO_DE_DEUDAS[d.tipo]} ${d.codigo}`}
        migas={[{ texto: TITULO_DE_DEUDAS[d.tipo], a: `/m/registro/${d.tipo === 'por_cobrar' ? 'por-cobrar' : 'por-pagar'}` }, { texto: d.codigo }]}
        accionesSecundarias={
          <>
            <Insignia tono={tonoDeEstadoDeDeuda(d)}>{textoDeEstadoDeDeuda(d)}</Insignia>
            {puedeProgramar ? <Boton onClick={() => setHoja('pago')}>Programar pago</Boton> : null}
            {abierta && puedeEditar ? <Boton onClick={() => setHoja('editar')}>Editar</Boton> : null}
            {abierta && puedeAnular && !conPagos ? <MenuDeAcciones etiqueta="Más acciones de la deuda" texto="Más" acciones={[{ etiqueta: 'Anular', peligro: true, onSeleccionar: () => setHoja('anular') }]} /> : null}
            {conPagos && puedeAnular ? <Boton variante="peligro" icono="borrar" onClick={() => setHoja('todo')}>Anular todo</Boton> : null}
          </>
        }
      />
      <QueSigueDeLaDeuda d={d} alAbonar={abierta && puedeEditar ? () => setHoja('abono') : null} />
      {paso >= 0 ? <BarraDeEstado pasos={[...PASOS_DE_DEUDA]} actual={paso} etiqueta="Estado de la deuda" /> : null}
      <GrupoDeCifras etiqueta="Cifras de la deuda">
        <Cifra etiqueta="Total" valor={formatearSoles(d.totalCentimos)} />
        <Cifra etiqueta="Abonado" valor={formatearSoles(d.abonadoCentimos)} tono={d.abonadoCentimos > 0 ? 'exito' : 'neutro'} />
        <Cifra etiqueta="Saldo" valor={formatearSoles(d.saldoCentimos)} tono={d.estado === 'anulada' || d.saldoCentimos === 0 ? 'neutro' : d.vencida ? 'peligro' : 'aviso'} />
      </GrupoDeCifras>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Dato nombre="Contacto">{d.contactoNombre}</Dato>
        <Dato nombre="Concepto">{vista.concepto}</Dato>
        <Dato nombre="Fecha">{formatearDia(d.fecha)}</Dato>
        <Dato nombre="Vence">{d.venceEn ? formatearDia(d.venceEn) : '—'}</Dato>
        <Dato nombre="Notas">{d.notas ?? '—'}</Dato>
        <Dato nombre="Registrada">{formatearFechaHora(d.creadoEn)}</Dato>
        {d.anuladoEn ? <Dato nombre="Anulada">{formatearFechaHora(d.anuladoEn)} · {d.motivoAnulacion ?? 'Sin motivo'}</Dato> : null}
      </dl>
      <SeccionDeConstancia d={d} />
      <HistoriaDeLaDeuda d={vista} />
      <HojaDeAbono abierto={hoja === 'abono'} deuda={d} abonos={d.abonos} cuentas={cuentas.data?.items ?? []} alCerrar={() => setHoja(null)} />
      <HojaProgramarPago abierto={hoja === 'pago'} deuda={hoja === 'pago' ? aDeudaParaPagar(d) : null} alCerrar={() => setHoja(null)} />
      <HojaDeDeuda abierto={hoja === 'editar'} deuda={d} alCerrar={() => setHoja(null)} />
      <HojaParaAnularTodo deudaId={hoja === 'todo' ? d.id : null} alCerrar={() => setHoja(null)} />
      <HojaMotivo
        abierto={hoja === 'anular'}
        titulo={`Anular ${d.codigo}`}
        textoEnviar="Continuar"
        alEnviar={async (motivo) => resolverAccion(await anularDeuda(d.id, motivo), `${d.codigo} anulada.`)}
        alCerrar={() => setHoja(null)}
      />
    </div>
  );
}

/** Ficha de una deuda: estado, cifras, historia (abonos y cambios de total) y acciones. Con abonos vivos se anula todo junto. */
export function PantallaDeuda() {
  const { id = '' } = useParams();
  const consulta = useQuery({ queryKey: [...CLAVE_REGISTRO, 'deuda', id], queryFn: async () => datosOError(await verDeuda(id)) });
  if (consulta.isPending) {
    return (
      <div aria-busy="true" aria-label="Cargando deuda" className="flex flex-col gap-2">
        <Esqueleto className="h-8 w-1/2" />
        <Esqueleto className="h-40" />
      </div>
    );
  }
  if (consulta.isError) return <EstadoVacio titulo="No encontramos esta deuda" descripcion={consulta.error.message} icono="caja" />;
  return <Contenido d={consulta.data} />;
}
