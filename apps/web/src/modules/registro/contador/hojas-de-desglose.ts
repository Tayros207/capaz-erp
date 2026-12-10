import type { DeudaDto, MovimientoDto } from '@capaz/shared';
import type { Hoja } from '../../../shared/formato/xlsx/libro.ts';
import { notaDeCuenta, type Extras, type SaldoDeCuenta } from './extras.ts';
import { juntar, sinContacto, sinTransferencias, sumarMontos, sumarSaldos } from './desglose.ts';

// Las hojas que cortan el mes por día, por cliente o proveedor y por cuenta.

const deTipo = (l: readonly MovimientoDto[], tipo: MovimientoDto['tipo']) => l.filter((m) => m.tipo === tipo);
const entradaYSalida = (l: readonly MovimientoDto[]) => [sumarMontos(deTipo(l, 'ingreso')), sumarMontos(deTipo(l, 'egreso'))] as const;

export function hojaDeDias(movimientos: readonly MovimientoDto[], notas: string[]): Hoja {
  const dias = juntar(sinTransferencias(movimientos), (m) => m.fecha).sort((a, b) => a[0]!.fecha.localeCompare(b[0]!.fecha));
  let acumulado = 0;
  return {
    nombre: 'Día por día',
    titulo: 'Cuánto entró y salió cada día',
    notas,
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 }, { titulo: 'Movimientos', tipo: 'entero', ancho: 13, total: true }, { titulo: 'Entró', tipo: 'soles', ancho: 16, total: true },
      { titulo: 'Salió', tipo: 'soles', ancho: 16, total: true }, { titulo: 'Quedó', tipo: 'soles', ancho: 16, total: true }, { titulo: 'Acumulado del mes', tipo: 'soles', ancho: 19 },
    ],
    filas: dias.map((l) => {
      const [entro, salio] = entradaYSalida(l);
      acumulado += entro - salio;
      return [l[0]!.fecha, l.length, entro, salio, entro - salio, acumulado];
    }),
  };
}

type Ficha = { id: string; nombre: string; movimientos: MovimientoDto[]; deudas: DeudaDto[] };

function fichas(movimientos: readonly MovimientoDto[], deudas: readonly DeudaDto[], tipo: DeudaDto['tipo']): Ficha[] {
  // Por id, no por nombre: dos contactos pueden llamarse igual.
  const porId = new Map<string, Ficha>();
  const de = (id: string, nombre: string): Ficha => {
    const f = porId.get(id) ?? { id, nombre, movimientos: [], deudas: [] };
    porId.set(id, f);
    return f;
  };
  for (const m of movimientos) de(m.contactoId ?? '', m.contactoNombre ?? sinContacto(tipo)).movimientos.push(m);
  for (const d of deudas) de(d.contactoId, d.contactoNombre).deudas.push(d);
  return [...porId.values()];
}

/** Una fila por cliente (o proveedor): lo del mes y lo que sigue pendiente. Sin nadie, no hay hoja. */
export function hojaDeContactos(movimientos: readonly MovimientoDto[], deudas: readonly DeudaDto[], tipo: DeudaDto['tipo'], documentos: Extras['documentos'], notas: string[]): Hoja[] {
  const cobrar = tipo === 'por_cobrar';
  const delTipo = deTipo(sinTransferencias(movimientos), cobrar ? 'ingreso' : 'egreso');
  const filas = fichas(delTipo, deudas.filter((d) => d.tipo === tipo), tipo)
    .map((f) => ({ ...f, mes: sumarMontos(f.movimientos), saldo: sumarSaldos(f.deudas), vencido: sumarSaldos(f.deudas.filter((d) => d.vencida)) }))
    .sort((a, b) => b.mes - a.mes || b.saldo - a.saldo || a.nombre.localeCompare(b.nombre));
  if (filas.length === 0) return [];
  return [{
    nombre: cobrar ? 'Por cliente' : 'Por proveedor',
    titulo: cobrar ? 'Cliente por cliente' : 'Proveedor por proveedor',
    notas,
    columnas: [
      { titulo: cobrar ? 'Cliente' : 'Proveedor', tipo: 'texto', ancho: 34 }, { titulo: 'RUC / DNI', tipo: 'texto', ancho: 17 }, { titulo: 'Pagos del mes', tipo: 'entero', ancho: 16, total: true },
      { titulo: cobrar ? 'Te pagó en el mes' : 'Le pagaste en el mes', tipo: 'soles', ancho: 22, total: true }, { titulo: 'Último pago', tipo: 'fecha', ancho: 13 },
      { titulo: 'Deudas abiertas', tipo: 'entero', ancho: 17, total: true }, { titulo: cobrar ? 'Te debe hoy' : 'Le debes hoy', tipo: 'soles', ancho: 17, total: true }, { titulo: 'De eso, vencido', tipo: 'soles', ancho: 17, total: true },
    ],
    filas: filas.map((f) => [f.nombre, documentos?.get(f.id) ?? '', f.movimientos.length, f.mes, f.movimientos.map((m) => m.fecha).sort().at(-1) ?? null, f.deudas.length, f.saldo, f.vencido]),
  }];
}

/** Lo que pasó por cada cuenta. Las transferencias van aparte: cambian la cuenta pero no son ingreso ni gasto. */
export function hojaDeCuentas(movimientos: readonly MovimientoDto[], saldos: readonly SaldoDeCuenta[] | null, notas: string[]): Hoja {
  const porCuenta = new Map<string, { nombre: string; lista: MovimientoDto[]; saldo?: SaldoDeCuenta }>();
  for (const c of saldos ?? []) porCuenta.set(c.cuentaId, { nombre: c.nombre, lista: [], saldo: c });
  for (const m of movimientos) {
    const c = porCuenta.get(m.cuentaId) ?? { nombre: m.cuentaNombre, lista: [] };
    c.lista.push(m);
    porCuenta.set(m.cuentaId, c);
  }
  const filas = [...porCuenta.entries()].sort(([, a], [, b]) => a.nombre.localeCompare(b.nombre)).map(([id, { nombre, lista, saldo }]) => {
    const [entro, salio] = entradaYSalida(sinTransferencias(lista));
    const [llego, paso] = entradaYSalida(lista.filter((m) => m.transferenciaId !== null));
    const mes = [lista.length, entro, salio, llego, paso];
    const nota = notaDeCuenta(id, movimientos, saldo);
    return saldos ? [nombre, saldo?.inicialCentimos ?? null, ...mes, saldo?.finalCentimos ?? null, nota] : [nombre, ...mes, entro - salio + llego - paso, nota];
  });
  const plata = (titulo: string) => ({ titulo, tipo: 'soles' as const, ancho: 20, total: true });
  const delMes = [{ titulo: 'Movimientos', tipo: 'entero' as const, ancho: 13, total: true }, plata('Entró'), plata('Salió'), plata('Llegó de otra cuenta'), plata('Pasó a otra cuenta')];
  return {
    nombre: 'Por cuenta',
    titulo: 'Lo que pasó por cada cuenta',
    notas: saldos ? notas : [...notas, '«Cambio en el mes» no es el saldo de la cuenta: no incluye lo que ya había.'],
    columnas: [{ titulo: 'Cuenta', tipo: 'texto', ancho: 28 }, ...(saldos ? [plata('Empezó con'), ...delMes, plata('Terminó con')] : [...delMes, plata('Cambio en el mes')]), { titulo: 'Atención', tipo: 'texto', ancho: 34 }],
    filas,
  };
}
