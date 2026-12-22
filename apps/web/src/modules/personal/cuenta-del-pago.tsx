import { CLASES_DE_DESCUENTO, CLASES_DE_EXTRA, formatearSoles, NOMBRE_DE_CLASE_DE_CONCEPTO, type ClaseDeConcepto } from '@capaz/shared';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { CampoMonto } from '../../shared/ui/campo-monto.tsx';
import { CampoSelect } from '../../shared/ui/campo-select.tsx';
import { Insignia } from '../../shared/ui/insignia.tsx';
import { lineaNueva, type AdelantoDelPago, type ErroresDePago, type FormularioDePago, type LineaLibre } from './logica-pagos.ts';

// La cuenta de un pago, editable: lo que le toca, los adelantos que debe, los extras y los demás descuentos.

const EXTRAS: readonly ClaseDeConcepto[] = CLASES_DE_EXTRA;
const DESCUENTOS: readonly ClaseDeConcepto[] = CLASES_DE_DESCUENTO.filter((c) => c !== 'adelanto');
const NOMBRE_CORTO: Partial<Record<ClaseDeConcepto, string>> = { otro_extra: 'Otro', otro_descuento: 'Otro', retencion: 'Retención del contador' };
const nombre = (c: ClaseDeConcepto) => NOMBRE_CORTO[c] ?? NOMBRE_DE_CLASE_DE_CONCEPTO[c];
const esOtro = (c: ClaseDeConcepto) => c === 'otro_extra' || c === 'otro_descuento';

type PropsDeLinea = { linea: LineaLibre; clases: readonly ClaseDeConcepto[]; alCambiar: (c: Partial<LineaLibre>) => void; alQuitar: () => void };

function Linea({ linea, clases, alCambiar, alQuitar }: PropsDeLinea) {
  return (
    <li className="flex flex-col gap-2 rounded-control border border-borde p-3">
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
        <CampoSelect etiqueta="Qué es" value={linea.clase} onChange={(e) => alCambiar({ clase: e.target.value as ClaseDeConcepto })}>
          {clases.map((c) => <option key={c} value={c}>{nombre(c)}</option>)}
        </CampoSelect>
        <CampoMonto etiqueta="Monto" valor={linea.monto} alCambiar={(monto) => alCambiar({ monto })} />
        <Boton variante="fantasma" icono="borrar" aria-label={`Quitar ${nombre(linea.clase)}`} onClick={alQuitar} />
      </div>
      {esOtro(linea.clase) ? <Campo etiqueta="¿Por qué? (opcional)" maxLength={200} value={linea.descripcion} onChange={(e) => alCambiar({ descripcion: e.target.value })} /> : null}
    </li>
  );
}

type PropsDeLineas = { titulo: string; agregar: string; clases: readonly ClaseDeConcepto[]; lineas: LineaLibre[]; alCambiar: (lineas: LineaLibre[]) => void };

function Lineas({ titulo, agregar, clases, lineas, alCambiar }: PropsDeLineas) {
  const cambiarUna = (clave: number, c: Partial<LineaLibre>) => alCambiar(lineas.map((l) => (l.clave === clave ? { ...l, ...c } : l)));
  return (
    <section aria-label={titulo} className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium text-texto">{titulo}</h3>
        <Boton variante="fantasma" icono="mas" onClick={() => alCambiar([...lineas, lineaNueva(clases[0] as ClaseDeConcepto)])}>{agregar}</Boton>
      </div>
      {lineas.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {lineas.map((l) => <Linea key={l.clave} linea={l} clases={clases} alCambiar={(c) => cambiarUna(l.clave, c)} alQuitar={() => alCambiar(lineas.filter((x) => x.clave !== l.clave))} />)}
        </ul>
      ) : null}
    </section>
  );
}

function Adelanto({ a, alCambiar }: { a: AdelantoDelPago; alCambiar: (monto: AdelantoDelPago['monto']) => void }) {
  const queda = a.disponibleCentimos - (a.monto ?? 0);
  const ayuda = queda < 0 ? undefined : queda === 0 ? 'Con esto termina de pagarlo.' : `Después le quedará debiendo ${formatearSoles(queda)}.`;
  return (
    <li className="flex flex-col gap-2 rounded-control border border-borde p-3">
      {a.pausado ? <span className="self-start"><Insignia tono="neutro">En pausa: no se descuenta solo</Insignia></span> : null}
      <CampoMonto etiqueta={`${a.codigo} · debe ${formatearSoles(a.disponibleCentimos)}`} valor={a.monto} alCambiar={alCambiar} ayuda={ayuda} error={queda < 0 ? `Solo debe ${formatearSoles(a.disponibleCentimos)}.` : undefined} />
    </li>
  );
}

function Adelantos({ adelantos, alCambiar }: { adelantos: AdelantoDelPago[]; alCambiar: (adelantos: AdelantoDelPago[]) => void }) {
  if (adelantos.length === 0) return null;
  return (
    <section aria-label="Adelantos que debe" className="flex flex-col gap-2">
      <h3 className="font-medium text-texto">Adelantos que debe</h3>
      <p className="text-sm text-texto-suave">Lo que escribas se le descuenta en este pago. Deja en blanco el que no quieras descontar hoy.</p>
      <ul className="flex flex-col gap-2">
        {adelantos.map((a) => <Adelanto key={a.adelantoId} a={a} alCambiar={(monto) => alCambiar(adelantos.map((x) => (x.adelantoId === a.adelantoId ? { ...x, monto } : x)))} />)}
      </ul>
    </section>
  );
}

type Props = { form: FormularioDePago; errores: ErroresDePago; alCambiar: (c: Partial<FormularioDePago>) => void; /** Un pago suelto no tiene «lo que le toca»: tiene un monto. */ suelto?: boolean };

export function CuentaDelPago({ form, errores, alCambiar, suelto = false }: Props) {
  return (
    <div className="flex flex-col gap-4">
      <CampoMonto etiqueta={suelto ? 'Monto del pago' : 'Le toca'} valor={form.base} alCambiar={(base) => alCambiar({ base })} error={errores.base} ayuda={suelto ? undefined : 'Lo que gana por este período. Cámbialo si esta vez es distinto.'} />
      <Adelantos adelantos={form.adelantos} alCambiar={(adelantos) => alCambiar({ adelantos })} />
      {errores.adelantos ? <p role="alert" className="text-sm font-medium text-peligro">{errores.adelantos}</p> : null}
      <Lineas titulo="Extras" agregar="Agregar extra" clases={EXTRAS} lineas={form.extras} alCambiar={(extras) => alCambiar({ extras })} />
      <Lineas titulo="Otros descuentos" agregar="Agregar descuento" clases={DESCUENTOS} lineas={form.descuentos} alCambiar={(descuentos) => alCambiar({ descuentos })} />
      {errores.lineas ? <p role="alert" className="text-sm font-medium text-peligro">{errores.lineas}</p> : null}
    </div>
  );
}
