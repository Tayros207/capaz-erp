import { randomUUID } from 'node:crypto';
import { exito, rechazo, type CuentaDeProveedorDto, type ErrorDeRespuesta } from '@capaz/shared';
import { CifradoInvalido, type Cifrador } from '../../../core/conectores/cifrado.js';
import { hashCanonico } from '../../../core/herramientas/confirmacion.js';
import { definirHerramienta, type ContextoDeHerramienta, type HerramientaRegistrada } from '../../../core/herramientas/tipos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { etiquetaDeCuenta, normalizarNumeroDeCuenta, puedeDesactivarse, puedeVerificarse } from '../domain/cuentas-de-proveedor.js';
import { bloquearCuenta, cuentasParecidas, cuentaViva, insertarCuenta, marcarInactiva, marcarVerificada, numeroCifradoDe, verCuenta, verProveedor } from '../repositories/cuentas-de-proveedor.repository.js';
import { leerConfig } from '../repositories/pagos-config.repository.js';
import { anotarEvento } from '../repositories/pagos-eventos.repository.js';
import { contarPagosVivosConCuenta } from '../repositories/pagos.repository.js';
import { MODULO } from './comun.js';
import { ID_DE_CUENTA_DE_EJEMPLO, ID_DE_PROVEEDOR_DE_EJEMPLO, noExisteCuenta, rechazoDePago } from './pagos-comun.js';
import { aCuentaDeProveedorDto } from './pagos-mapeo.js';

// Cuentas de destino de los proveedores (D9, D10). El número se cifra con el cifrador de `core/conectores` (AES-256-GCM, clave
// `CONEXIONES_CLAVE`, que llega por la inyección de Nest) y sale una sola vez, por `cuenta_proveedor_ver_numero`, dejando evento.
// Una cuenta nunca se edita: cambiarla es crear otra, que no sirve hasta que se verifica; la anterior queda inactiva entonces.

const sinClave = () => rechazo('sin_conexion', 'El servidor no tiene configurada la clave de cifrado: no se pueden guardar números de cuenta.');
const aadDeCuenta = (empresaId: string, cuentaId: string): string => `cuenta_de_proveedor:${empresaId}:${cuentaId}`;
const ID = { nombre: 'id', queSeAnota: 'Identificador de la cuenta del proveedor.', ejemplo: ID_DE_CUENTA_DE_EJEMPLO };
/** Lo que queda en la auditoría: nunca el número, solo banco, últimas 4 y estado. */
const AUDITAR = (idDeEntrada: string, d: CuentaDeProveedorDto | null) => ({
  entidadTipo: 'cuenta_proveedor',
  entidadId: d?.id ?? idDeEntrada,
  resumen: d ? { estado: d.estado, banco: d.banco, ultimos4: d.ultimos4 } : undefined,
});

type Entrada = { proveedorId: string; banco: CuentaDeProveedorDto['banco']; tipoNumero: CuentaDeProveedorDto['tipoNumero']; numero: string; titular: string; moneda: CuentaDeProveedorDto['moneda']; reemplazaAId?: string };
type Revisada = { ok: true; proveedorNombre: string; numero: string; ultimos4: string } | { ok: false; error: ErrorDeRespuesta };

/** Las comprobaciones de la cuenta nueva, sin escribir. */
async function revisarEntrada(tx: Transaccion, ctx: ContextoDeHerramienta, a: Entrada): Promise<Revisada> {
  const proveedor = await verProveedor(tx, ctx, a.proveedorId);
  if (!proveedor) return rechazo('no_encontrado', 'No existe ese proveedor.');
  if (!proveedor.activo) return rechazo('conflicto', 'Ese proveedor está archivado o fusionado con otro.');
  if (!proveedor.esProveedor) return rechazo('argumentos_invalidos', `«${proveedor.nombre}» no está marcado como proveedor: cámbialo en su ficha.`);
  const n = normalizarNumeroDeCuenta(a.banco, a.tipoNumero, a.numero);
  if (!n.ok) return rechazo(n.codigo, n.mensaje);
  if (a.reemplazaAId) {
    const vieja = await verCuenta(tx, ctx, a.reemplazaAId);
    if (!vieja) return rechazo('no_encontrado', 'No existe la cuenta que se quiere reemplazar.');
    if (vieja.proveedorId !== a.proveedorId) return rechazo('conflicto', 'La cuenta que se reemplaza es de otro proveedor.');
    if (vieja.estado === 'inactiva') return rechazo('conflicto', 'La cuenta que se quiere reemplazar ya está inactiva.');
  }
  return { ok: true, proveedorNombre: proveedor.nombre, numero: n.numero, ultimos4: n.ultimos4 };
}

/** ¿Ese proveedor ya tiene esa misma cuenta (pendiente o verificada)? Compara los números descifrados. */
async function yaExiste(tx: Transaccion, ctx: ContextoDeHerramienta, cifrador: Cifrador, a: Entrada, numero: string, ultimos4: string): Promise<boolean> {
  for (const c of await cuentasParecidas(tx, ctx, { proveedorId: a.proveedorId, banco: a.banco, tipoNumero: a.tipoNumero, ultimos4 })) {
    try {
      if (cifrador.descifrar(c.numeroCifrado, aadDeCuenta(ctx.empresaId, c.id)) === numero) return true;
    } catch (e) {
      if (!(e instanceof CifradoInvalido)) throw e;
    }
  }
  return false;
}

function crearGuardar(cifrador: Cifrador | null): HerramientaRegistrada {
  return definirHerramienta('cuenta_proveedor_guardar', {
    modulo: MODULO,
    permiso: 'registro:pagos_programar',
    criticidad: 'critica',
    ayuda: {
      titulo: 'Anotar la cuenta de un proveedor',
      paraQueSirve: 'Guarda dónde se le paga a un proveedor (banco, número de cuenta, CCI o celular, y el titular). El número se guarda cifrado. La cuenta nace «pendiente» y no sirve para pagar hasta que otra persona la verifique. Nunca se edita una cuenta: para cambiarla se anota otra y se indica cuál reemplaza.',
      cuandoUsarla: 'Al empezar a pagarle a un proveedor o cuando cambia de cuenta. Cambiar de cuenta es la forma más común de desviar un pago: por eso se verifica aparte.',
      campos: [
        { nombre: 'proveedorId', queSeAnota: 'El proveedor dueño de la cuenta.', ejemplo: ID_DE_PROVEEDOR_DE_EJEMPLO },
        { nombre: 'banco', queSeAnota: 'bcp, interbank, bbva, scotiabank, nacion, yape, plin u otro.', ejemplo: 'bcp' },
        { nombre: 'tipoNumero', queSeAnota: 'cuenta (8 a 20 cifras), cci (20 cifras) o celular (Yape o Plin).', ejemplo: 'cuenta' },
        { nombre: 'numero', queSeAnota: 'El número; se aceptan espacios y guiones.', ejemplo: '194-1234567-0-12' },
        { nombre: 'titular', queSeAnota: 'A nombre de quién está la cuenta.', ejemplo: 'Papelera Lima SAC' },
        { nombre: 'moneda', queSeAnota: 'PEN (por defecto) o USD.', ejemplo: 'PEN' },
        { nombre: 'reemplazaAId', queSeAnota: 'Si cambia la cuenta, la anterior; pasará a inactiva cuando esta se verifique (opcional).', ejemplo: ID_DE_CUENTA_DE_EJEMPLO },
      ],
      ejemploTecleado: 'anotar la cuenta BCP 194-1234567-0-12 de Papelera Lima SAC para el proveedor Papelera Lima',
      ejemploHablado: 'guarda la cuenta del BCP de Papelera Lima',
      erroresComunes: ['El contacto no está marcado como proveedor.', 'El número no cuadra con el tipo (CCI: 20 cifras; celular: 9 cifras que empiezan con 9).', 'Ese proveedor ya tiene esa cuenta.', 'El servidor no tiene la clave de cifrado configurada.'],
      relacionadas: ['cuenta_proveedor_verificar', 'cuentas_proveedor_listar', 'cuenta_proveedor_desactivar'],
    },
    auditar: (a, d) => AUDITAR(a.proveedorId, d),
    async resumir(a, ctx, tx) {
      const r = await revisarEntrada(tx, ctx, a);
      if (!r.ok) return r;
      const cambio = a.reemplazaAId ? ' Reemplaza a otra cuenta, que quedará inactiva cuando esta se verifique.' : '';
      return {
        ok: true,
        resumen: {
          resumen: `Anotarás la cuenta ${etiquetaDeCuenta(a.banco, r.ultimos4)} (${a.moneda}) a nombre de «${a.titular}» para «${r.proveedorNombre}». No servirá para pagar hasta que otra persona la verifique.${cambio}`,
          huella: hashCanonico({ proveedorId: a.proveedorId, banco: a.banco, tipoNumero: a.tipoNumero, ultimos4: r.ultimos4, titular: a.titular, moneda: a.moneda, reemplazaAId: a.reemplazaAId ?? null }),
        },
      };
    },
    async ejecutar(a, ctx, tx) {
      if (!cifrador) return sinClave();
      const r = await revisarEntrada(tx, ctx, a);
      if (!r.ok) return r;
      if (await yaExiste(tx, ctx, cifrador, a, r.numero, r.ultimos4)) return rechazo('conflicto', `«${r.proveedorNombre}» ya tiene esa cuenta (${etiquetaDeCuenta(a.banco, r.ultimos4)}).`);
      const id = randomUUID();
      const c = cifrador.cifrar(r.numero, aadDeCuenta(ctx.empresaId, id));
      await insertarCuenta(tx, ctx, { id, proveedorId: a.proveedorId, banco: a.banco, tipoNumero: a.tipoNumero, numeroCifrado: c.cifrado, claveVersion: c.version, ultimos4: r.ultimos4, titular: a.titular, moneda: a.moneda, reemplazaAId: a.reemplazaAId ?? null });
      await anotarEvento(tx, ctx, { entidad: 'cuenta', cuentaId: id, accion: 'cuenta_creada', estadoNuevo: 'pendiente', datos: { banco: a.banco, tipoNumero: a.tipoNumero, ultimos4: r.ultimos4, moneda: a.moneda, reemplazaAId: a.reemplazaAId ?? null } });
      const f = await verCuenta(tx, ctx, id);
      if (!f) throw new Error('La cuenta guardada no se pudo leer.');
      return exito(aCuentaDeProveedorDto(f));
    },
  });
}

const cuentaVerificar = definirHerramienta('cuenta_proveedor_verificar', {
  modulo: MODULO,
  permiso: 'registro:pagos_aprobar',
  criticidad: 'critica',
  ayuda: {
    titulo: 'Verificar la cuenta de un proveedor',
    paraQueSirve: 'Da por buena una cuenta anotada, después de confirmarla con el proveedor. Solo una cuenta verificada sirve para aprobar pagos. Si la cuenta reemplazaba a otra, la anterior pasa a inactiva. La verifica otra persona, no quien la anotó (salvo en el modo de un solo usuario).',
    cuandoUsarla: 'Después de anotar una cuenta nueva o un cambio de cuenta, una vez comprobado con el proveedor que es suya.',
    campos: [ID],
    ejemploTecleado: 'verificar la cuenta BCP ···9012 de Papelera Lima',
    ejemploHablado: 'confirma la cuenta nueva de Papelera Lima, ya hablé con ellos',
    erroresComunes: ['La cuenta la anotaste tú: debe verificarla otra persona.', 'Esa cuenta ya está verificada o inactiva.', 'La confirmación venció o la cuenta cambió: vuelve a pedirla.'],
    relacionadas: ['cuenta_proveedor_guardar', 'cuentas_proveedor_listar', 'cuenta_proveedor_desactivar'],
  },
  auditar: (a, d) => AUDITAR(a.id, d?.cuenta ?? null),
  async resumir(a, ctx, tx) {
    const f = await verCuenta(tx, ctx, a.id);
    if (!f) return { ok: false, error: noExisteCuenta().error };
    const unSolo = (await leerConfig(tx, ctx)).unSoloUsuario;
    const regla = puedeVerificarse({ estado: f.estado as 'pendiente', creadaPor: f.creadaPor }, ctx.usuarioId, unSolo);
    if (!regla.ok) return { ok: false, error: { codigo: regla.codigo, mensaje: regla.mensaje } };
    const vieja = f.reemplazaAId ? await cuentaViva(tx, ctx, f.reemplazaAId) : null;
    const aviso = vieja && vieja.estado !== 'inactiva' ? ` La cuenta anterior (${etiquetaDeCuenta(vieja.banco as 'bcp', vieja.ultimos4)}) quedará inactiva.` : '';
    return {
      ok: true,
      resumen: {
        resumen: `Verificarás la cuenta ${etiquetaDeCuenta(f.banco as 'bcp', f.ultimos4)} (${f.moneda}) de «${f.proveedorNombre}», a nombre de «${f.titular}». Desde ese momento se podrán aprobar pagos a ella.${aviso}`,
        huella: hashCanonico({ id: f.id, estado: f.estado, reemplazaAId: f.reemplazaAId, vieja: vieja?.estado ?? null }),
      },
    };
  },
  async ejecutar(a, ctx, tx) {
    const f = await bloquearCuenta(tx, ctx, a.id);
    if (!f) return noExisteCuenta();
    const regla = puedeVerificarse({ estado: f.estado as 'pendiente', creadaPor: f.creadaPor }, ctx.usuarioId, (await leerConfig(tx, ctx)).unSoloUsuario);
    if (!regla.ok) return rechazoDePago(regla);
    if (!(await marcarVerificada(tx, ctx, f.id))) return rechazo('conflicto', 'La cuenta cambió mientras se verificaba: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'cuenta', cuentaId: f.id, accion: 'cuenta_verificada', estadoAnterior: 'pendiente', estadoNuevo: 'verificada', datos: { banco: f.banco, ultimos4: f.ultimos4, reemplazaAId: f.reemplazaAId } });
    let reemplazadaId: string | null = null;
    const vieja = f.reemplazaAId ? await cuentaViva(tx, ctx, f.reemplazaAId) : null;
    if (vieja && vieja.estado !== 'inactiva' && (await marcarInactiva(tx, ctx, vieja.id, 'Reemplazada por una cuenta nueva ya verificada.'))) {
      reemplazadaId = vieja.id;
      await anotarEvento(tx, ctx, { entidad: 'cuenta', cuentaId: vieja.id, accion: 'cuenta_desactivada', estadoAnterior: vieja.estado, estadoNuevo: 'inactiva', motivo: 'Reemplazada por una cuenta nueva ya verificada.', datos: { reemplazadaPor: f.id } });
    }
    const final = await verCuenta(tx, ctx, f.id);
    if (!final) throw new Error('La cuenta verificada no se pudo leer.');
    return exito({ cuenta: aCuentaDeProveedorDto(final), reemplazadaId });
  },
});

const cuentaDesactivar = definirHerramienta('cuenta_proveedor_desactivar', {
  modulo: MODULO,
  permiso: 'registro:pagos_programar',
  criticidad: 'normal',
  ayuda: {
    titulo: 'Dejar de usar la cuenta de un proveedor',
    paraQueSirve: 'Marca una cuenta como inactiva: no se podrá elegir para pagos nuevos. No se borra ni se edita; el historial queda.',
    cuandoUsarla: 'Cuando el proveedor cerró la cuenta, se anotó una por error o hay dudas sobre ella.',
    campos: [ID, { nombre: 'motivo', queSeAnota: 'Por qué se deja de usar.', ejemplo: 'El proveedor cambió de banco' }],
    ejemploTecleado: 'desactivar la cuenta BCP ···9012 porque el proveedor cambió de banco',
    ejemploHablado: 'ya no usemos la cuenta vieja de Papelera Lima',
    erroresComunes: ['Esa cuenta ya está inactiva.', 'La cuenta no existe o es de otra empresa.'],
    relacionadas: ['cuentas_proveedor_listar', 'cuenta_proveedor_guardar'],
  },
  auditar: (a, d) => AUDITAR(a.id, d),
  async ejecutar(a, ctx, tx) {
    const f = await bloquearCuenta(tx, ctx, a.id);
    if (!f) return noExisteCuenta();
    const regla = puedeDesactivarse(f.estado as 'pendiente');
    if (!regla.ok) return rechazoDePago(regla);
    if (!(await marcarInactiva(tx, ctx, f.id, a.motivo))) return rechazo('conflicto', 'La cuenta cambió mientras se desactivaba: vuelve a intentarlo.');
    await anotarEvento(tx, ctx, { entidad: 'cuenta', cuentaId: f.id, accion: 'cuenta_desactivada', estadoAnterior: f.estado, estadoNuevo: 'inactiva', motivo: a.motivo, datos: { banco: f.banco, ultimos4: f.ultimos4 } });
    const vivos = await contarPagosVivosConCuenta(tx, ctx, f.id);
    const final = await verCuenta(tx, ctx, f.id);
    if (!final) throw new Error('La cuenta desactivada no se pudo leer.');
    const avisos = vivos > 0 ? [{ codigo: 'pagos_con_cuenta_inactiva', nivel: 'comercial' as const, mensaje: `Hay ${vivos} ${vivos === 1 ? 'pago' : 'pagos'} sin pagar que usan esta cuenta: elige otra cuenta antes de aprobarlos.` }] : [];
    return exito(aCuentaDeProveedorDto(final), { avisos });
  },
});

function crearVerNumero(cifrador: Cifrador | null): HerramientaRegistrada {
  return definirHerramienta('cuenta_proveedor_ver_numero', {
    modulo: MODULO,
    permiso: 'registro:pagos_ejecutar',
    criticidad: 'normal',
    ayuda: {
      titulo: 'Ver el número completo de una cuenta de proveedor',
      paraQueSirve: 'Muestra el número completo de una cuenta, que en todas las listas aparece oculto. Cada vez que se pide queda registrado quién lo vio y cuándo. Solo desde la pantalla.',
      cuandoUsarla: 'Cuando quien paga necesita copiar el número al banco o comprobar una cuenta con el proveedor.',
      campos: [ID],
      ejemploTecleado: 'ver el número de la cuenta BCP ···9012',
      ejemploHablado: 'muéstrame el número completo de la cuenta de Papelera Lima',
      erroresComunes: ['Solo se muestra desde la pantalla, no por el asistente ni por conexiones.', 'La cuenta no existe o es de otra empresa.', 'No se pudo descifrar: la clave de cifrado cambió.'],
      relacionadas: ['cuentas_proveedor_listar', 'pagos_listar'],
    },
    auditar: (a) => ({ entidadTipo: 'cuenta_proveedor', entidadId: a.id }),
    async ejecutar(a, ctx, tx) {
      if (ctx.canal !== 'ui') return rechazo('sin_permiso', 'El número completo de una cuenta solo se muestra en la pantalla.');
      if (!cifrador) return sinClave();
      const f = await numeroCifradoDe(tx, ctx, a.id);
      if (!f) return noExisteCuenta();
      let numero: string;
      try {
        numero = cifrador.descifrar(f.numeroCifrado, aadDeCuenta(ctx.empresaId, f.id));
      } catch (e) {
        if (e instanceof CifradoInvalido) return rechazo('conflicto', 'No se pudo leer el número: la clave de cifrado cambió. Anota la cuenta de nuevo.');
        throw e;
      }
      // El evento y la entrega del número van en la misma transacción: si uno falla, el otro no ocurre.
      await anotarEvento(tx, ctx, { entidad: 'cuenta', cuentaId: f.id, accion: 'numero_visto', datos: { banco: f.banco, ultimos4: numero.slice(-4) } });
      return exito({ id: f.id, banco: f.banco as 'bcp', tipoNumero: f.tipoNumero as 'cuenta', numero, titular: f.titular, moneda: f.moneda as 'PEN' });
    },
  });
}

/** Las cinco herramientas que escriben cuentas o muestran su número; el cifrador viene de la inyección de Nest (puede faltar). */
export function crearHerramientasDeCuentasDeProveedor(cifrador: Cifrador | null): HerramientaRegistrada[] {
  return [crearGuardar(cifrador), cuentaVerificar, cuentaDesactivar, crearVerNumero(cifrador)];
}
