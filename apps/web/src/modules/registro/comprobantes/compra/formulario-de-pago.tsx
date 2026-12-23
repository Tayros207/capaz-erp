import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { ComprobanteDto } from '@capaz/shared';
import { datosOError } from '../../../../shared/api/consultas.ts';
import { Boton } from '../../../../shared/ui/boton.tsx';
import { Campo } from '../../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../../../shared/ui/campo-select.tsx';
import { notificar } from '../../../../shared/ui/notificar.ts';
import { SelectorDeRegistro } from '../../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos, crearDeuda, listarCategorias, registrarMovimiento } from '../../api.ts';
import { CLAVE_REGISTRO } from '../../claves.ts';
import { categoriasDe, diaEnZona, ETIQUETA_DE_CUENTA, ETIQUETA_DE_MEDIO, mensajeDeRechazo, type MedioDePago } from '../../logica.ts';
import { useCuentas } from '../../use-registro.ts';
import { refrescarCompra } from './api-de-la-compra.ts';
import { argumentosDeDeuda, argumentosDeEgreso, avisoDeEfectivo, formularioDePago, validarPago, type ErroresDePago, type FormularioDePago } from './logica-de-la-compra.ts';

// «¿Cómo se pagó?»: al contado anota el egreso; al crédito deja la deuda por pagar, que entra sola en Pagos.

type PropsDeParte = { form: FormularioDePago; errores: ErroresDePago; hoy: string; cambiar: (c: Partial<FormularioDePago>) => void };

function AlContado({ form, errores, hoy, cambiar }: PropsDeParte) {
  const cuentas = (useCuentas().data?.items ?? []).filter((c) => c.archivadoEn === null);
  const categorias = useQuery({ queryKey: [...CLAVE_REGISTRO, 'categorias'], queryFn: async () => datosOError(await listarCategorias()) });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Campo etiqueta="Qué día se pagó" type="date" max={hoy} value={form.fecha} error={errores.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
      <CampoSelect etiqueta="Medio de pago" value={form.medioDePago} onChange={(e) => cambiar({ medioDePago: e.target.value as MedioDePago })}>
        {Object.entries(ETIQUETA_DE_MEDIO).map(([valor, texto]) => <option key={valor} value={valor}>{texto}</option>)}
      </CampoSelect>
      <CampoSelect etiqueta="De qué cuenta salió" value={form.cuentaId} onChange={(e) => cambiar({ cuentaId: e.target.value })}>
        <option value="">La principal</option>
        {cuentas.map((c) => <option key={c.id} value={c.id}>{c.nombre} · {ETIQUETA_DE_CUENTA[c.tipo]}</option>)}
      </CampoSelect>
      <CampoSelect etiqueta="Categoría" value={form.categoriaId} onChange={(e) => cambiar({ categoriaId: e.target.value })}>
        <option value="">Sin categoría</option>
        {categoriasDe('egreso', categorias.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </CampoSelect>
    </div>
  );
}

function AlCredito({ form, errores, cambiar, conProveedor }: PropsDeParte & { conProveedor: boolean }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {conProveedor ? null : <SelectorDeRegistro etiqueta="A quién se le debe" valor={form.proveedor} alCambiar={(proveedor) => cambiar({ proveedor })} buscar={buscarContactos} error={errores.proveedor} textoSinResultados="Ningún contacto se parece: créalo en Clientes." />}
      <Campo etiqueta="Vence (opcional)" type="date" value={form.venceEn} error={errores.venceEn} onChange={(e) => cambiar({ venceEn: e.target.value })} />
    </div>
  );
}

const FORMAS = [{ valor: 'contado', texto: 'Ya se pagó' }, { valor: 'credito', texto: 'Queda por pagar' }] as const;

export function FormularioDePagoDeCompra({ comprobante, alCerrar }: { comprobante: ComprobanteDto; alCerrar: () => void }) {
  const [hoy] = useState(() => diaEnZona(new Date()));
  const [form, setForm] = useState(() => formularioDePago(comprobante, hoy));
  const [errores, setErrores] = useState<ErroresDePago>({});
  const [fallo, setFallo] = useState<string>();
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<FormularioDePago>) => setForm((f) => ({ ...f, ...c }));
  const aviso = avisoDeEfectivo(comprobante, form);
  const alContado = form.forma === 'contado';

  async function guardar() {
    const e = validarPago(form, comprobante, hoy);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    setFallo(undefined);
    const r = alContado ? await registrarMovimiento(argumentosDeEgreso(comprobante, form)) : await crearDeuda(argumentosDeDeuda(comprobante, form));
    setGuardando(false);
    if (r.ok && 'datos' in r) {
      notificar(alContado ? `Pago anotado: ${r.datos.codigo}.` : `Quedó por pagar: ${r.datos.codigo}. Ya está en Pagos.`, 'exito');
      await refrescarCompra();
      alCerrar();
    } else if ('error' in r) setFallo(mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }

  return (
    <form noValidate className="flex flex-col gap-3" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0">
        <legend className="sr-only">Cómo se pagó</legend>
        {FORMAS.map((f) => (
          <label key={f.valor} className="flex min-h-11 items-center gap-2 text-sm font-medium text-texto">
            <input type="radio" name={`forma-${comprobante.id}`} checked={form.forma === f.valor} onChange={() => cambiar({ forma: f.valor })} />{f.texto}
          </label>
        ))}
      </fieldset>
      <CampoMonto etiqueta={alContado ? 'Cuánto se pagó' : 'Cuánto se debe'} valor={form.monto} error={errores.monto} ayuda="El total del comprobante, en soles." alCambiar={(monto) => cambiar({ monto })} />
      {alContado ? <AlContado form={form} errores={errores} hoy={hoy} cambiar={cambiar} /> : <AlCredito form={form} errores={errores} hoy={hoy} cambiar={cambiar} conProveedor={comprobante.contactoId !== null} />}
      {aviso ? <p role="status" className="rounded-control border border-aviso/25 bg-aviso/10 p-2 text-sm text-aviso">{aviso}</p> : null}
      {fallo ? <p role="alert" className="text-sm font-medium text-peligro">{fallo}</p> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>{alContado ? 'Anotar el pago' : 'Dejar por pagar'}</Boton>
      </div>
    </form>
  );
}
