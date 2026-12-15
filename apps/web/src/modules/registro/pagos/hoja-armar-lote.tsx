import { useState } from 'react';
import { useNavigate } from 'react-router';
import { BANCOS_DE_PAGO, formatearSoles, NOMBRES_DE_BANCO, type BancoDePago, type PagoDto } from '@capaz/shared';
import { notificar } from '../../../shared/ui/notificar.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { HojaInferior } from '../../../shared/ui/hoja-inferior.tsx';
import { refrescarRegistro } from '../acciones.ts';
import { cuentasVivas, ETIQUETA_DE_CUENTA } from '../logica.ts';
import { useCuentas } from '../use-registro.ts';
import { armarLote } from './api.ts';
import { argumentosDeArmarLote, lineasDeProblemaDeLote, loteEnBlanco, textoDeCantidadDePagos, validarLote, type ErroresDeLote, type FormularioDeLote } from './logica-lotes.ts';
import { CajaDeProblema } from './piezas.tsx';

type Props = { abierto: boolean; pagos: readonly PagoDto[]; alCerrar: () => void; alArmar: () => void };

function ResumenDeElegidos({ pagos }: { pagos: readonly PagoDto[] }) {
  const total = pagos.reduce((t, p) => t + p.montoCentimos, 0);
  return (
    <section aria-label="Pagos del lote" className="flex flex-col gap-1 rounded-control border border-borde bg-superficie-alta p-3 text-sm">
      <p className="font-semibold text-texto">{textoDeCantidadDePagos(pagos.length)} · <span className="tabular-nums">{formatearSoles(total)}</span></p>
      <ul className="max-h-32 overflow-y-auto text-texto-suave">
        {pagos.map((p) => <li key={p.id} className="flex justify-between gap-3"><span className="min-w-0 truncate">{p.proveedorNombre}</span><span className="tabular-nums">{formatearSoles(p.montoCentimos)}</span></li>)}
      </ul>
    </section>
  );
}

function CuentaPagadora({ form, errores, cambiar }: { form: FormularioDeLote; errores: ErroresDeLote; cambiar: (c: Partial<FormularioDeLote>) => void }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-control border border-borde p-3">
      <legend className="px-1 text-sm font-medium text-texto">Cuenta del banco con la que se paga (opcional)</legend>
      <p className="text-sm text-texto-suave">Solo para reconocerla: un nombre corto, el banco y las últimas 4 cifras. Nunca anotes el número completo ni claves.</p>
      <Campo etiqueta="Alias" maxLength={60} placeholder="Por ejemplo, BCP soles empresa" value={form.alias} onChange={(e) => cambiar({ alias: e.target.value })} error={errores.alias} />
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelect etiqueta="Banco" value={form.banco} onChange={(e) => cambiar({ banco: e.target.value as '' | BancoDePago })}>
          <option value="">Sin indicar</option>
          {BANCOS_DE_PAGO.map((b) => <option key={b} value={b}>{NOMBRES_DE_BANCO[b]}</option>)}
        </CampoSelect>
        <Campo etiqueta="Últimas 4 cifras" inputMode="numeric" maxLength={4} autoComplete="off" value={form.ultimos4} onChange={(e) => cambiar({ ultimos4: e.target.value.replace(/\D/g, '') })} error={errores.ultimos4} />
      </div>
    </fieldset>
  );
}

function Contenido({ pagos, alCerrar, alArmar }: Omit<Props, 'abierto'>) {
  const navegar = useNavigate();
  const cuentas = useCuentas();
  const [form, setForm] = useState<FormularioDeLote>(() => loteEnBlanco());
  const [errores, setErrores] = useState<ErroresDeLote>({});
  const [problema, setProblema] = useState<string[] | null>(null);
  const [armando, setArmando] = useState(false);
  const cambiar = (c: Partial<FormularioDeLote>) => { setForm((f) => ({ ...f, ...c })); setProblema(null); };

  async function armar() {
    const e = validarLote(form);
    setErrores(e);
    if (Object.keys(e).length > 0) return;
    setArmando(true);
    const r = await armarLote(argumentosDeArmarLote(form, pagos.map((p) => p.id)));
    setArmando(false);
    if (r.ok && 'datos' in r) {
      await refrescarRegistro();
      notificar(`Lote ${r.datos.lote.codigo} armado.`, 'exito');
      alArmar();
      alCerrar();
      return void navegar(`/m/registro/pagos/lotes/${r.datos.lote.id}`);
    }
    // Todo o nada: el servidor nombra cada pago con su problema y no se arma nada.
    if ('error' in r) setProblema(lineasDeProblemaDeLote(r.error));
  }

  return (
    <form noValidate className="flex flex-col gap-4" onSubmit={(ev) => { ev.preventDefault(); void armar(); }}>
      <ResumenDeElegidos pagos={pagos} />
      <CampoSelect etiqueta="¿De qué cuenta de Dinero sale?" value={form.cuentaId} onChange={(e) => cambiar({ cuentaId: e.target.value })} ayuda="Al marcar cada pago como pagado, el dinero sale de esta cuenta.">
        <option value="">La cuenta principal</option>
        {cuentasVivas(cuentas.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.nombre} · {ETIQUETA_DE_CUENTA[c.tipo]}</option>)}
      </CampoSelect>
      <CuentaPagadora form={form} errores={errores} cambiar={cambiar} />
      {problema ? <CajaDeProblema titulo="No se armó el lote: ningún pago cambió" lineas={problema} /> : null}
      <div className="flex justify-end gap-2">
        <Boton variante="fantasma" onClick={alCerrar}>Cerrar</Boton>
        <Boton type="submit" variante="primario" cargando={armando}>Armar lote</Boton>
      </div>
    </form>
  );
}

/** Arma un lote con los pagos aprobados elegidos (todo o nada): el servidor dice qué pago falla y por qué. */
export function HojaArmarLote({ abierto, ...resto }: Props) {
  return (
    <HojaInferior abierto={abierto} alCerrar={resto.alCerrar} titulo="Armar lote de pago">
      {abierto ? <Contenido {...resto} /> : null}
    </HojaInferior>
  );
}
