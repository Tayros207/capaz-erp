import { sustentoDeCompra, textoDeSustento, type DatosDeSustento, type Regimen } from '@capaz/shared';

/** Una línea que dice qué vale este comprobante de compra: si descuenta IGV y si sirve como gasto. */
export function LineaDeSustento({ regimen, ...datos }: DatosDeSustento & { regimen: Regimen | null }) {
  const s = sustentoDeCompra(datos);
  const tono = s.clase === 'no_deducible' ? 'border-aviso/25 bg-aviso/10 text-aviso' : 'border-borde text-texto-suave';
  return <p role="status" className={`rounded-control border p-2 text-sm ${tono}`}>{textoDeSustento(s, regimen)}</p>;
}

/** La casilla «Salió con mi RUC», solo para lo que la necesita (boletas y tickets de compra). */
export function CasillaDeRuc({ marcada, alCambiar }: { marcada: boolean; alCambiar: (v: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm text-texto">
      <input type="checkbox" className="size-5" checked={marcada} onChange={(e) => alCambiar(e.target.checked)} />
      Salió con mi RUC
    </label>
  );
}
