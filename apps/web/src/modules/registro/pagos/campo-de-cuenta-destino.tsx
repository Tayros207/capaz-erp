import { useQuery } from '@tanstack/react-query';
import type { CuentaDeDestinoDto } from '@capaz/shared';
import { datosOError } from '../../../shared/api/consultas.ts';
import { CampoSelect } from '../../../shared/ui/campo-select.tsx';
import { listarCuentasDeProveedor } from './api.ts';
import { CLAVE_PAGOS } from './claves.ts';
import { TEXTO_DE_ESTADO_DE_CUENTA } from './logica-cuentas.ts';
import { avisoDeCuentasPorVerificar, cuentasParaElegir, textoDeOpcionDeCuenta } from './logica-programar.ts';

type Props = {
  proveedorId: string | undefined;
  valor: string;
  alCambiar: (id: string) => void;
  error?: string;
  /** La cuenta que ya tiene el pago: se deja a la vista aunque aún no esté verificada, para que el campo diga la verdad. */
  actual?: CuentaDeDestinoDto | null;
};

/** La cuenta a la que se pagará: solo las verificadas del mismo proveedor. Puede quedar para después, pero hace falta para aprobar. */
export function CampoDeCuentaDestino({ proveedorId, valor, alCambiar, error, actual }: Props) {
  const cuentas = useQuery({
    queryKey: [...CLAVE_PAGOS, 'cuentas-del-proveedor', proveedorId],
    queryFn: async () => datosOError(await listarCuentasDeProveedor({ proveedorId, limite: 100, incluirInactivas: false })).items,
    enabled: !!proveedorId,
  });
  if (!proveedorId) return <CampoSelect etiqueta="Cuenta de destino" disabled ayuda="Elige primero el proveedor."><option value="">—</option></CampoSelect>;
  const { elegibles, porVerificar } = cuentasParaElegir(cuentas.data ?? []);
  const aviso = avisoDeCuentasPorVerificar(porVerificar);
  const ayuda = cuentas.isError
    ? 'No pudimos cargar las cuentas del proveedor. Puedes programar el pago y elegir la cuenta después.'
    : [elegibles.length === 0 && !cuentas.isPending ? 'Este proveedor no tiene una cuenta verificada todavía.' : null, aviso].filter(Boolean).join(' ') || 'Hace falta una cuenta verificada para aprobar el pago.';
  return (
    <CampoSelect etiqueta="Cuenta de destino" value={valor} onChange={(e) => alCambiar(e.target.value)} error={error} ayuda={ayuda} disabled={cuentas.isPending}>
      <option value="">Elegir después</option>
      {actual && !elegibles.some((c) => c.id === actual.id) ? <option value={actual.id}>{textoDeOpcionDeCuenta(actual)} ({TEXTO_DE_ESTADO_DE_CUENTA[actual.estado].toLowerCase()})</option> : null}
      {elegibles.map((c) => <option key={c.id} value={c.id}>{textoDeOpcionDeCuenta(c)}</option>)}
    </CampoSelect>
  );
}
