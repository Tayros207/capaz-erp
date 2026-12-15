import {
  BANCOS_DE_PAGO, MAXIMO_DE_TITULAR, NOMBRES_DE_BANCO, type BancoDePago, type CuentaDeProveedorDto, type EntradaDe, type EstadoDeCuentaDeProveedor, type MonedaDePago,
  type TipoDeNumeroDeCuenta,
} from '@capaz/shared';
import type { TonoDeInsignia } from '../../../shared/ui/insignia.tsx';
import type { PermisosDePagos } from './logica-pagos.ts';

// Lógica pura de «Proveedores y cuentas»: agrupar, qué botones ve cada permiso y el formulario de una cuenta nueva. Las reglas del
// número espejan las del servidor (que decide siempre): así el error sale antes de enviar. El número completo solo existe aquí
// mientras se teclea; las listas nunca lo traen.

export const TEXTO_DE_TIPO_DE_NUMERO: Readonly<Record<TipoDeNumeroDeCuenta, string>> = { cuenta: 'Número de cuenta', cci: 'CCI (20 cifras)', celular: 'Celular (Yape o Plin)' };
export const TEXTO_CORTO_DE_TIPO: Readonly<Record<TipoDeNumeroDeCuenta, string>> = { cuenta: 'Cuenta', cci: 'CCI', celular: 'Celular' };
export const TEXTO_DE_ESTADO_DE_CUENTA: Readonly<Record<EstadoDeCuentaDeProveedor, string>> = { pendiente: 'Por verificar', verificada: 'Verificada', inactiva: 'Inactiva' };
export const TONO_DE_ESTADO_DE_CUENTA: Readonly<Record<EstadoDeCuentaDeProveedor, TonoDeInsignia>> = { pendiente: 'aviso', verificada: 'exito', inactiva: 'neutro' };
export const TEXTO_DE_MONEDA: Readonly<Record<MonedaDePago, string>> = { PEN: 'Soles', USD: 'Dólares' };

/** `BCP ···1234`: lo único del número que se muestra en las listas. */
export const etiquetaDeCuenta = (banco: BancoDePago, ultimos4: string): string => `${NOMBRES_DE_BANCO[banco]} ···${ultimos4}`;

const BILLETERAS: readonly BancoDePago[] = ['yape', 'plin'];

/** Qué tipos de número admite cada banco: Yape y Plin, solo celular; los bancos, cuenta o CCI; «Otro», cualquiera. */
export function tiposDeNumeroDe(banco: BancoDePago): readonly TipoDeNumeroDeCuenta[] {
  if (BILLETERAS.includes(banco)) return ['celular'];
  return banco === 'otro' ? ['cuenta', 'cci', 'celular'] : ['cuenta', 'cci'];
}

// ---- Agrupar ----

const ORDEN_DE_ESTADO: Readonly<Record<EstadoDeCuentaDeProveedor, number>> = { verificada: 0, pendiente: 1, inactiva: 2 };

export type ProveedorConCuentas = { proveedorId: string; proveedorNombre: string; cuentas: CuentaDeProveedorDto[] };

/** Proveedores por nombre y, dentro de cada uno, primero las que se usan (verificadas), luego las por verificar y al final las inactivas. */
export function agruparPorProveedor(cuentas: readonly CuentaDeProveedorDto[]): ProveedorConCuentas[] {
  const por = new Map<string, ProveedorConCuentas>();
  for (const c of cuentas) {
    const grupo = por.get(c.proveedorId) ?? { proveedorId: c.proveedorId, proveedorNombre: c.proveedorNombre, cuentas: [] };
    grupo.cuentas.push(c);
    por.set(c.proveedorId, grupo);
  }
  return [...por.values()]
    .map((g) => ({ ...g, cuentas: [...g.cuentas].sort((a, b) => ORDEN_DE_ESTADO[a.estado] - ORDEN_DE_ESTADO[b.estado] || b.creadaEn.localeCompare(a.creadaEn)) }))
    .sort((a, b) => a.proveedorNombre.localeCompare(b.proveedorNombre, 'es'));
}

// ---- Qué botones ve cada permiso ----

export type BotonesDeCuenta = { verificar: boolean; desactivar: boolean; verNumero: boolean; reemplazar: boolean };

/** Verificar: aprobadores y cuentas por verificar. Desactivar y cambiar: quien programa. El número completo: solo quien paga (nunca un lector). */
export function botonesDeCuenta(c: Pick<CuentaDeProveedorDto, 'estado'>, p: PermisosDePagos): BotonesDeCuenta {
  return {
    verificar: p.aprobar && c.estado === 'pendiente',
    desactivar: p.programar && c.estado !== 'inactiva',
    verNumero: p.ejecutar && c.estado !== 'inactiva',
    reemplazar: p.programar && c.estado !== 'inactiva',
  };
}

/** Qué se le dice a quien guardó una cuenta: queda por verificar y quién puede hacerlo. */
export const textoDeVerificacion = (unSoloUsuario: boolean): string =>
  unSoloUsuario
    ? 'La cuenta se guarda «por verificar». Como la empresa está en el modo de un solo usuario, puedes verificarla tú mismo después de comprobarla con el proveedor.'
    : 'La cuenta se guarda «por verificar» y no se puede usar para pagar hasta que otra persona la verifique. Así nadie cambia a dónde se paga por su cuenta.';

// ---- Formulario de cuenta nueva ----

export type FormularioDeCuentaDeProveedor = {
  proveedor: { id: string; nombre: string } | null;
  banco: BancoDePago;
  tipoNumero: TipoDeNumeroDeCuenta;
  numero: string;
  titular: string;
  moneda: MonedaDePago;
  /** La cuenta que esta reemplaza (pasa a inactiva cuando esta se verifique). */
  reemplazaAId: string | null;
};
export type ErroresDeCuentaDeProveedor = Partial<Record<'proveedor' | 'banco' | 'tipoNumero' | 'numero' | 'titular', string>>;

export const cuentaDeProveedorEnBlanco = (proveedor: FormularioDeCuentaDeProveedor['proveedor'] = null): FormularioDeCuentaDeProveedor => ({
  proveedor, banco: 'bcp', tipoNumero: 'cuenta', numero: '', titular: '', moneda: 'PEN', reemplazaAId: null,
});

/** Al cambiar de banco el tipo de número se ajusta si el banco no admite el que había. */
export function conBanco(f: FormularioDeCuentaDeProveedor, banco: BancoDePago): FormularioDeCuentaDeProveedor {
  const tipos = tiposDeNumeroDe(banco);
  return { ...f, banco, tipoNumero: tipos.includes(f.tipoNumero) ? f.tipoNumero : tipos[0]! };
}

/** El número solo con cifras (se quitan espacios y guiones), como lo guarda el servidor. */
export const cifrasDelNumero = (texto: string): string => texto.replace(/[\s-]/g, '');

export function validarNumero(banco: BancoDePago, tipo: TipoDeNumeroDeCuenta, texto: string): string | undefined {
  const numero = cifrasDelNumero(texto);
  if (!numero) return 'Indica el número.';
  if (!/^\d+$/.test(numero)) return 'El número solo lleva cifras (se aceptan espacios y guiones).';
  if (!tiposDeNumeroDe(banco).includes(tipo)) return BILLETERAS.includes(banco) ? `${NOMBRES_DE_BANCO[banco]} se paga al número de celular.` : `Un número de celular es de Yape o Plin, no de ${NOMBRES_DE_BANCO[banco]}.`;
  if (tipo === 'celular' && !/^9\d{8}$/.test(numero)) return 'El celular lleva 9 cifras y empieza con 9.';
  if (tipo === 'cci' && numero.length !== 20) return 'El CCI lleva exactamente 20 cifras.';
  if (tipo === 'cuenta' && (numero.length < 8 || numero.length > 20)) return 'El número de cuenta lleva de 8 a 20 cifras.';
  return undefined;
}

export function validarCuentaDeProveedor(f: FormularioDeCuentaDeProveedor): ErroresDeCuentaDeProveedor {
  const e: ErroresDeCuentaDeProveedor = {};
  if (!f.proveedor) e.proveedor = 'Elige el proveedor.';
  if (!(BANCOS_DE_PAGO as readonly string[]).includes(f.banco)) e.banco = 'Elige un banco de la lista.';
  const numero = validarNumero(f.banco, f.tipoNumero, f.numero);
  if (numero) e.numero = numero;
  const titular = f.titular.trim();
  if (!titular) e.titular = 'Indica el titular de la cuenta.';
  else if (titular.length > MAXIMO_DE_TITULAR) e.titular = `El titular admite hasta ${MAXIMO_DE_TITULAR} caracteres.`;
  return e;
}

export function argumentosDeCuentaDeProveedor(f: FormularioDeCuentaDeProveedor): EntradaDe<'cuenta_proveedor_guardar'> {
  if (!f.proveedor) throw new Error('No se guarda una cuenta sin proveedor.');
  const args: EntradaDe<'cuenta_proveedor_guardar'> = {
    proveedorId: f.proveedor.id, banco: f.banco, tipoNumero: f.tipoNumero, numero: cifrasDelNumero(f.numero), titular: f.titular.trim(), moneda: f.moneda,
  };
  if (f.reemplazaAId) args.reemplazaAId = f.reemplazaAId;
  return args;
}

/** El número en bloques para leerlo y copiarlo al banco: de a cuatro cifras (un celular, de tres en tres). */
export function numeroEnBloques(numero: string, tipo: TipoDeNumeroDeCuenta): string {
  const tamano = tipo === 'celular' ? 3 : 4;
  return (numero.match(new RegExp(`.{1,${tamano}}`, 'g')) ?? [numero]).join(' ');
}
