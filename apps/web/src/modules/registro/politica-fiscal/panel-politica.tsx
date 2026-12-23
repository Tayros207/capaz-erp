import { useEffect, useState } from 'react';
import { NOMBRES_DE_COMPROBANTE, NOMBRES_DE_REGIMEN, REGIMENES, REGLAS_DE_SERIE_BASE, tasaIgvReducida, TASAS_DE_PAGO_A_CUENTA, textoDeTasaIgv, TIPOS_DE_COMPROBANTE, type PoliticaFiscal, type Regimen, type TipoDeComprobante } from '@capaz/shared';
import { clienteDeConsultas } from '../../../shared/api/cliente-de-consultas.ts';
import { llamar } from '../../../shared/api/herramientas.ts';
import { Boton } from '../../../shared/ui/boton.tsx';
import { Campo } from '../../../shared/ui/campo.tsx';
import { CampoPorcentaje } from '../../../shared/ui/campo-porcentaje.tsx';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { EstadoVacio } from '../../../shared/ui/estado-vacio.tsx';
import { Esqueleto } from '../../../shared/ui/esqueleto.tsx';
import { notificar } from '../../../shared/ui/notificar.ts';
import { mensajeDeRechazo } from '../logica.ts';
import { problemasDeLaPolitica, reglaNueva, reglasLimpias } from './logica.ts';
import { CLAVE_DE_POLITICA, usePoliticaFiscal } from './usar-politica.ts';

// Ajustes › Comprobantes: cómo declara esta empresa. Es lo único que cambia de una empresa a otra; las pantallas de
// Comprobantes y de Declaración solo la leen. Quien no puede configurar la ve, sin botón de guardar.

function ReglasDeSerie({ politica, editable, alCambiar }: { politica: PoliticaFiscal; editable: boolean; alCambiar: (p: PoliticaFiscal) => void }) {
  const cambiarRegla = (i: number, cambio: Partial<PoliticaFiscal['reglasDeSerie'][number]>) =>
    alCambiar({ ...politica, reglasDeSerie: politica.reglasDeSerie.map((r, j) => (j === i ? { ...r, ...cambio } : r)) });
  return (
    <section aria-labelledby="reglas-de-serie" className="flex flex-col gap-2">
      <h3 id="reglas-de-serie" className="text-sm font-semibold text-texto">Cómo se reconoce cada serie</h3>
      <p className="text-sm text-texto-suave">Al escribir una serie, Capaz sugiere el tipo de comprobante. Las de tu empresa mandan sobre las de siempre ({REGLAS_DE_SERIE_BASE.map((r) => `${r.prefijo}… ${NOMBRES_DE_COMPROBANTE[r.tipo].toLowerCase()}`).join(', ')}). Sirve, por ejemplo, para tratar como «Otro» (sin crédito fiscal) lo que tu contador indique.</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {politica.reglasDeSerie.map((r, i) => (
          <li key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
            <Campo etiqueta="La serie empieza con" value={r.prefijo} maxLength={10} disabled={!editable} placeholder="FCT" onChange={(e) => cambiarRegla(i, { prefijo: e.target.value.toUpperCase() })} />
            <CampoSelect etiqueta="Es" value={r.tipo} disabled={!editable} onChange={(e) => cambiarRegla(i, { tipo: e.target.value as TipoDeComprobante })}>
              {TIPOS_DE_COMPROBANTE.map((t) => <option key={t} value={t}>{t} · {NOMBRES_DE_COMPROBANTE[t]}</option>)}
            </CampoSelect>
            {editable ? <Boton variante="fantasma" aria-label="Quitar esta regla" onClick={() => alCambiar({ ...politica, reglasDeSerie: politica.reglasDeSerie.filter((_, j) => j !== i) })}>Quitar</Boton> : <span />}
          </li>
        ))}
      </ul>
      {politica.reglasDeSerie.length === 0 ? <p className="text-sm text-texto-suave">Tu empresa no tiene reglas propias: rigen las de siempre.</p> : null}
      {editable ? <div><Boton onClick={() => alCambiar({ ...politica, reglasDeSerie: [...politica.reglasDeSerie, reglaNueva()] })}>Agregar regla</Boton></div> : null}
    </section>
  );
}

export function PanelDePoliticaFiscal({ puedeConfigurar }: { puedeConfigurar: boolean }) {
  const { consulta, politica: guardada } = usePoliticaFiscal();
  const [borrador, setBorrador] = useState<PoliticaFiscal | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [reducida] = useState(() => tasaIgvReducida(new Date().toLocaleDateString('en-CA')));
  useEffect(() => { if (consulta.data) setBorrador(null); }, [consulta.data]);
  if (consulta.isPending) return <div aria-busy="true" aria-label="Cargando la política" className="flex flex-col gap-2"><Esqueleto className="h-12" /><Esqueleto className="h-12" /></div>;
  if (consulta.isError) return <EstadoVacio titulo="No pudimos cargar la política" descripcion={consulta.error.message} icono="caja" accion={<Boton onClick={() => void consulta.refetch()}>Reintentar</Boton>} />;

  const p: PoliticaFiscal = borrador ?? guardada;
  const problemas = problemasDeLaPolitica(p);
  const delRegimen = TASAS_DE_PAGO_A_CUENTA[p.regimen];
  const cambiar = (nueva: PoliticaFiscal) => setBorrador(nueva);

  async function guardar() {
    setGuardando(true);
    const r = await llamar('politica_fiscal_guardar', { ...p, reglasDeSerie: reglasLimpias(p.reglasDeSerie) });
    setGuardando(false);
    if (r.ok && 'datos' in r) {
      notificar('Política guardada.', 'exito');
      setBorrador(null);
      await clienteDeConsultas.invalidateQueries({ queryKey: CLAVE_DE_POLITICA });
    } else if ('error' in r) notificar(mensajeDeRechazo(r.error.codigo, r.error.mensaje), 'error');
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-texto-suave">Así declara esta empresa. Cada empresa tiene la suya: el régimen, las tasas y el plazo para declarar una compra. Los comprobantes que ya anotaste no cambian; lo nuevo se anota y se calcula con esto. {guardada.personalizada ? '' : 'Todavía nadie la guardó: rigen los valores de partida.'}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <CampoSelect etiqueta="Régimen de la empresa" value={p.regimen} disabled={!puedeConfigurar} onChange={(e) => cambiar({ ...p, regimen: e.target.value as Regimen, tasaDeRentaMilesimas: null })}>
          {REGIMENES.map((r) => <option key={r} value={r}>{NOMBRES_DE_REGIMEN[r]}</option>)}
        </CampoSelect>
        {p.regimen === 'nrus' ? <span /> : (
          <CampoPorcentaje etiqueta="Pago a cuenta de renta" valor={p.tasaDeRentaMilesimas} placeholder={delRegimen === null ? '' : String(delRegimen / 1000)} disabled={!puedeConfigurar} ayuda="Vacío usa el del régimen. Tu contador puede darte otro (coeficiente, 0.8 %, 0 %…)." alCambiar={(v) => cambiar({ ...p, tasaDeRentaMilesimas: v })} />
        )}
        <CampoPorcentaje etiqueta="Tasa de IGV" valor={p.tasaIgvMilesimas} disabled={!puedeConfigurar} ayuda={`18 % es lo normal${reducida === null ? '' : `; ${textoDeTasaIgv(reducida)} para restaurantes y hoteles MYPE este año`}.`} alCambiar={(v) => cambiar({ ...p, tasaIgvMilesimas: v ?? 0 })} />
        <Campo etiqueta="Meses para declarar una compra" type="number" min={1} max={12} value={String(p.mesesParaUsarCredito)} disabled={!puedeConfigurar} ayuda="Cuántos meses después de emitida se puede usar su crédito fiscal. SUNAT da hasta 12." onChange={(e) => cambiar({ ...p, mesesParaUsarCredito: Number(e.target.value) })} />
      </div>
      <ReglasDeSerie politica={p} editable={puedeConfigurar} alCambiar={cambiar} />
      {problemas.length > 0 ? <ul role="alert" className="m-0 list-disc pl-5 text-sm text-peligro">{problemas.map((m) => <li key={m}>{m}</li>)}</ul> : null}
      {puedeConfigurar ? (
        <div className="flex gap-2">
          <Boton variante="primario" cargando={guardando} disabled={borrador === null || problemas.length > 0} onClick={() => void guardar()}>Guardar política</Boton>
          {borrador !== null ? <Boton variante="fantasma" onClick={() => setBorrador(null)}>Descartar cambios</Boton> : null}
        </div>
      ) : <p className="text-sm text-texto-suave">Solo quien configura Finanzas puede cambiarla.</p>}
    </div>
  );
}
