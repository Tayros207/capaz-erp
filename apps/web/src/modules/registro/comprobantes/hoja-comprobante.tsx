import { useState } from 'react';
import { MAXIMO_DE_MESES_PARA_CREDITO, NOMBRES_DE_COMPROBANTE, ORIGEN_FACTURA_DE_PROVEEDOR, type ComprobanteDto, type Regimen } from '@capaz/shared';
import { llamar } from '../../../shared/api/herramientas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoMonto } from '../../../shared/ui/campo-monto.tsx';
import { CampoPorcentaje } from '../../../shared/ui/campo-porcentaje.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { notificar } from '../../../shared/ui/notificar.ts';
import { SelectorDeRegistro } from '../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../api.ts';
import { mensajeDeRechazo } from '../logica.ts';
import { ayudaDelTipo } from '../contador/declaracion/explicacion.ts';
import { CampoDeMesDeDeclaracion, SustentoDeLaCompra, TextoDeOrigen } from './hoja-comprobante-partes.tsx';
import { argumentosDeComprobante, ayudaDeLaTasa, esNota, igvConTasa, importesDeTotal, revisionDeImportes, TASA_IGV_POR_DEFECTO, tiposDelSentido, validarComprobante, type ErroresDeComprobante, type FormularioDeComprobante } from './formulario-comprobante.ts';

type Props = {
  inicial: FormularioDeComprobante | null;
  /** Cuántos meses después de la emisión se puede declarar una compra (de la política de la empresa). */
  mesesParaUsarCredito?: number;
  /** El régimen de la empresa: en algunos el gasto no cambia la renta. */
  regimen?: Regimen | null;
  alCerrar: () => void;
  alGuardar: (c: ComprobanteDto) => void;
};

function Formulario({ inicial, mesesParaUsarCredito, regimen, alCerrar, alGuardar }: Required<Omit<Props, 'inicial'>> & { inicial: FormularioDeComprobante }) {
  const [form, setForm] = useState(inicial);
  const [errores, setErrores] = useState<ErroresDeComprobante>({});
  const [fallo, setFallo] = useState<string | undefined>();
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<FormularioDeComprobante>) => setForm((f) => ({ ...f, ...c }));
  const venta = form.sentido === 'venta';
  const revision = revisionDeImportes(form);

  async function guardar() {
    const e = validarComprobante(form, mesesParaUsarCredito);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    setFallo(undefined);
    const datos = argumentosDeComprobante(form);
    const r = form.corrige ? await llamar('comprobante_corregir', { id: form.corrige, comprobante: datos }) : await llamar('comprobante_registrar', datos);
    setGuardando(false);
    if (r.ok && 'datos' in r) {
      notificar(`${NOMBRES_DE_COMPROBANTE[r.datos.tipo]} ${r.datos.serie}-${r.datos.numero} ${form.corrige ? 'corregida' : 'anotada'}.`, 'exito');
      alGuardar(r.datos);
    } else if ('error' in r) setFallo(mensajeDeRechazo(r.error.codigo, r.error.mensaje));
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      {form.aviso ? <p role="status" className="rounded-control border border-aviso/25 bg-aviso/10 p-2 text-sm text-aviso">{form.aviso}</p> : null}
      <TextoDeOrigen form={form} />
      {form.corrige ? <p className="text-sm text-texto-suave">Cambia lo que esté mal y guarda. El registro anterior queda anulado como anotado por error.</p> : null}
      <SelectorDeRegistro etiqueta={venta ? 'Cliente (opcional en boletas pequeñas)' : 'Proveedor'} valor={form.contacto} alCambiar={(contacto) => cambiar({ contacto })} buscar={buscarContactos} error={errores.contacto} textoSinResultados="Ningún contacto se parece: créalo en Clientes." />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelect etiqueta="Tipo de comprobante" ayuda={ayudaDelTipo(form.tipo, form.sentido)} value={form.tipo} onChange={(e) => cambiar({ tipo: e.target.value as FormularioDeComprobante['tipo'] })}>
          {tiposDelSentido(form.sentido).map((t) => <option key={t} value={t}>{t} · {NOMBRES_DE_COMPROBANTE[t]}</option>)}
        </CampoSelect>
        <Campo etiqueta="Fecha de emisión" type="date" value={form.fecha} error={errores.fecha} onChange={(e) => cambiar({ fecha: e.target.value })} />
        <Campo etiqueta="Serie" value={form.serie} error={errores.serie} maxLength={20} placeholder={form.tipo === '03' ? 'B001' : 'F001'} onChange={(e) => cambiar({ serie: e.target.value })} />
        <Campo etiqueta="Número" inputMode="numeric" value={form.numero} error={errores.numero} maxLength={20} onChange={(e) => cambiar({ numero: e.target.value })} />
      </div>
      <CampoDeMesDeDeclaracion form={form} error={errores.periodo} mesesParaUsarCredito={mesesParaUsarCredito} alCambiar={(periodo) => cambiar({ periodo })} />
      <SustentoDeLaCompra form={form} regimen={regimen} alCambiar={(conRuc) => cambiar({ conRuc })} />
      {esNota(form.tipo) ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <CampoSelect etiqueta="Corrige un(a)" value={form.modificaTipo} onChange={(e) => cambiar({ modificaTipo: e.target.value as FormularioDeComprobante['tipo'] })}>
            <option value="01">Factura</option><option value="03">Boleta</option>
          </CampoSelect>
          <Campo etiqueta="Su serie" value={form.modificaSerie} error={errores.modificaSerie} maxLength={20} onChange={(e) => cambiar({ modificaSerie: e.target.value })} />
          <Campo etiqueta="Su número" inputMode="numeric" value={form.modificaNumero} error={errores.modificaNumero} maxLength={20} onChange={(e) => cambiar({ modificaNumero: e.target.value })} />
        </div>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {!form.origen ? <CampoMonto etiqueta="Total con IGV (opcional)" valor={null} ayuda="Escríbelo y Capaz separa la base y el IGV con la tasa de al lado." alCambiar={(total) => total !== null && cambiar(importesDeTotal(total, form.tasaIgv ?? TASA_IGV_POR_DEFECTO))} /> : null}
        <CampoPorcentaje etiqueta="Tasa de IGV" valor={form.tasaIgv} ayuda={ayudaDeLaTasa(form.fecha)} alCambiar={(tasaIgv) => cambiar({ tasaIgv, ...(tasaIgv !== null && form.base !== null && { igv: igvConTasa(form.base, tasaIgv) }) })} />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <CampoMonto etiqueta="Base sin IGV" valor={form.base} error={errores.base} alCambiar={(base) => cambiar({ base, ...(base !== null && form.tasaIgv !== null && { igv: igvConTasa(base, form.tasaIgv) }) })} />
        <CampoMonto etiqueta="IGV" valor={form.igv} error={errores.igv} alCambiar={(igv) => cambiar({ igv })} />
        <CampoMonto etiqueta="Parte sin IGV (exonerada o inafecta)" valor={form.noGravado} ayuda="Opcional. Lo que se vendió sin IGV; no va en la base." alCambiar={(noGravado) => cambiar({ noGravado })} />
      </div>
      {revision ? <p role="status" className={`rounded-control border p-2 text-sm ${revision.cuadra === false ? 'border-aviso/25 bg-aviso/10 text-aviso' : 'border-borde text-texto-suave'}`}>{revision.texto}</p> : null}
      {!venta ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoSelect etiqueta="Moneda" value={form.moneda} onChange={(e) => cambiar({ moneda: e.target.value as FormularioDeComprobante['moneda'] })}>
            <option value="PEN">Soles</option><option value="USD">Dólares</option><option value="EUR">Euros</option>
          </CampoSelect>
          {form.moneda !== 'PEN' ? <Campo etiqueta="Tipo de cambio" inputMode="decimal" value={form.tipoCambio} error={errores.tipoCambio} placeholder="3.715" ayuda="Soles por cada unidad. Sin él no entra en las sumas." onChange={(e) => cambiar({ tipoCambio: e.target.value })} /> : null}
        </div>
      ) : null}
      <Campo etiqueta="Notas (opcional)" value={form.notas} maxLength={500} onChange={(e) => cambiar({ notas: e.target.value })} />
      {fallo ? <p role="alert" className="text-sm font-medium text-peligro">{fallo}</p> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cancelar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>{form.corrige ? 'Guardar corrección' : 'Anotar comprobante'}</Boton>
      </div>
    </form>
  );
}

/** Hoja «Anotar comprobante»: el formulario se monta al abrir, así empieza limpio cada vez. */
export function HojaDeComprobante({ inicial, mesesParaUsarCredito = MAXIMO_DE_MESES_PARA_CREDITO, regimen = null, alCerrar, alGuardar }: Props) {
  const titulo = inicial?.corrige ? 'Corregir comprobante' : inicial?.origen?.tipo === ORIGEN_FACTURA_DE_PROVEEDOR ? 'Anotar un documento de Compras' : inicial?.sentido === 'compra' ? 'Anotar comprobante de compra' : 'Anotar comprobante de venta';
  return (
    <HojaInferior abierto={inicial !== null} alCerrar={alCerrar} titulo={titulo}>
      {inicial ? <Formulario inicial={inicial} mesesParaUsarCredito={mesesParaUsarCredito} regimen={regimen} alCerrar={alCerrar} alGuardar={alGuardar} /> : null}
    </HojaInferior>
  );
}
