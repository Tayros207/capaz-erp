import { useState, type Dispatch, type SetStateAction } from 'react';
import { BANCOS_DE_PAGO, MONEDAS_DE_PAGO, NOMBRES_DE_BANCO, TIPOS_DE_NUMERO_DE_CUENTA, type BancoDePago, type MonedaDePago, type TipoDeNumeroDeCuenta } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { SelectorDeRegistro } from '../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../api.ts';
import { aplicarAccion } from './acciones-de-pagos.ts';
import { guardarCuentaDeProveedor } from './api.ts';
import {
  argumentosDeCuentaDeProveedor, conBanco, cuentaDeProveedorEnBlanco, TEXTO_DE_MONEDA, TEXTO_DE_TIPO_DE_NUMERO, textoDeVerificacion, tiposDeNumeroDe, validarCuentaDeProveedor,
  type ErroresDeCuentaDeProveedor, type FormularioDeCuentaDeProveedor,
} from './logica-cuentas.ts';
import { useConfigDePagos } from './use-pagos.ts';

export type CuentaNueva = { proveedor: { id: string; nombre: string } | null; reemplazaAId: string | null } | null;

type CamposProps = { form: FormularioDeCuentaDeProveedor; errores: ErroresDeCuentaDeProveedor; setForm: Dispatch<SetStateAction<FormularioDeCuentaDeProveedor>>; cambiar: (c: Partial<FormularioDeCuentaDeProveedor>) => void };

function CamposDeCuenta({ form, errores, setForm, cambiar }: CamposProps) {
  return (
    <>
        <div className="grid gap-3 sm:grid-cols-2">
          <CampoSelect etiqueta="Banco" value={form.banco} onChange={(e) => setForm((f) => conBanco(f, e.target.value as BancoDePago))} error={errores.banco}>
            {BANCOS_DE_PAGO.map((b) => <option key={b} value={b}>{NOMBRES_DE_BANCO[b]}</option>)}
          </CampoSelect>
          <CampoSelect etiqueta="Tipo de número" value={form.tipoNumero} onChange={(e) => cambiar({ tipoNumero: e.target.value as TipoDeNumeroDeCuenta })}>
            {TIPOS_DE_NUMERO_DE_CUENTA.filter((t) => tiposDeNumeroDe(form.banco).includes(t)).map((t) => <option key={t} value={t}>{TEXTO_DE_TIPO_DE_NUMERO[t]}</option>)}
          </CampoSelect>
        </div>
        <Campo etiqueta="Número" inputMode="numeric" autoComplete="off" maxLength={40} value={form.numero} onChange={(e) => cambiar({ numero: e.target.value })} error={errores.numero} ayuda="Se aceptan espacios y guiones. Después solo se verán las últimas 4 cifras." />
        <Campo etiqueta="Titular de la cuenta" maxLength={120} value={form.titular} onChange={(e) => cambiar({ titular: e.target.value })} error={errores.titular} />
        <CampoSelect etiqueta="Moneda" value={form.moneda} onChange={(e) => cambiar({ moneda: e.target.value as MonedaDePago })}>
          {MONEDAS_DE_PAGO.map((m) => <option key={m} value={m}>{TEXTO_DE_MONEDA[m]}</option>)}
        </CampoSelect>
    </>
  );
}

function Contenido({ inicial, alCerrar }: { inicial: NonNullable<CuentaNueva>; alCerrar: () => void }) {
  const config = useConfigDePagos();
  const [form, setForm] = useState<FormularioDeCuentaDeProveedor>(() => ({ ...cuentaDeProveedorEnBlanco(inicial.proveedor), reemplazaAId: inicial.reemplazaAId }));
  const [errores, setErrores] = useState<ErroresDeCuentaDeProveedor>({});
  const [guardando, setGuardando] = useState(false);
  const cambiar = (c: Partial<FormularioDeCuentaDeProveedor>) => setForm((f) => ({ ...f, ...c }));

  async function guardar() {
    const e = validarCuentaDeProveedor(form);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setGuardando(true);
    // Crítica: el servidor pide confirmar antes de guardar. El número viaja una sola vez y nunca vuelve en una lista.
    const hecho = await aplicarAccion(guardarCuentaDeProveedor(argumentosDeCuentaDeProveedor(form)));
    setGuardando(false);
    if (!hecho) return;
    notificar('Cuenta guardada: queda por verificar.', 'exito');
    alCerrar();
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void guardar(); }}>
      {inicial.proveedor ? (
        <p className="text-sm text-texto-suave">Proveedor: <strong className="font-semibold text-texto">{inicial.proveedor.nombre}</strong></p>
      ) : (
        <SelectorDeRegistro etiqueta="Proveedor" valor={form.proveedor} alCambiar={(proveedor) => cambiar({ proveedor })} buscar={buscarContactos} textoSinResultados="Ningún proveedor se parece a eso" error={errores.proveedor} />
      )}
      <CamposDeCuenta form={form} errores={errores} setForm={setForm} cambiar={cambiar} />
      <p role="note" className="rounded-control border border-borde bg-superficie-alta px-3 py-2 text-sm text-texto">
        {textoDeVerificacion(config.data?.unSoloUsuario ?? false)}
        {inicial.reemplazaAId ? ' La cuenta anterior pasará a inactiva cuando esta se verifique.' : ''}
      </p>
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={guardando}>Guardar cuenta</Boton>
      </div>
    </form>
  );
}

/** Anota una cuenta nueva de un proveedor (o la que reemplaza a otra). Se guarda «por verificar». */
export function HojaCuentaDeProveedor({ nueva, alCerrar }: { nueva: CuentaNueva; alCerrar: () => void }) {
  return (
    <HojaInferior abierto={nueva !== null} alCerrar={alCerrar} titulo={nueva?.reemplazaAId ? 'Cambiar la cuenta del proveedor' : 'Nueva cuenta de proveedor'}>
      {nueva ? <Contenido inicial={nueva} alCerrar={alCerrar} /> : null}
    </HojaInferior>
  );
}
