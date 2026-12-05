import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { activarModulo, abrirSesion, crearEmpresa, darDeBajaModulo } from '../../core/herramientas/http-de-pruebas.js';
import { Relevo } from '../../core/eventos/relevo.js';
import { abrirPool } from '../../pruebas/base-de-pruebas.js';
import { ServidorMcpSimulado } from './cliente/pruebas.js';
import { agregarServidor, codigo, comoPersona, conectar, confirmar, crearTaller, datos, levantarMcp, llamadasA, nuevoMiembro, pedirConfirmacion, tallerListo, type Entorno } from '../../pruebas/mcp.js';

// Servidores y cuentas por persona contra PostgreSQL real y el servidor MCP simulado: la cuenta es solo de su dueña, la
// credencial no sale a ninguna parte, el `state` vale una vez y quien sale de la empresa no deja nada atrás.

let e: Entorno;
beforeAll(async () => {
  e = await levantarMcp();
});
afterAll(() => e.cerrar());

const intercambios = () => e.sim.peticiones.filter((p) => p.ruta === '/token').length;

describe('el módulo y sus servidores', () => {
  it('nace apagado: una empresa sin el módulo no tiene nada', async () => {
    const dueno = await abrirSesion(e.app, 'Sin módulo');
    const empresaId = await crearEmpresa(dueno, 'Sin MCP');
    expect(codigo(await dueno.herramienta('mcp_servidores_listar', {}))).toBe('modulo_no_disponible');
    await activarModulo(empresaId, 'mcp');
    const items = datos(await dueno.herramienta('mcp_servidores_listar', {})).items;
    expect(items).toEqual([expect.objectContaining({ id: null, catalogo: 'notion', estado: null, sinConfirmar: true, url: 'https://mcp.notion.com/mcp' })]);
  });

  it('activa Notion del catálogo sin salir a la red; la dirección completa solo la ve quien administra', async () => {
    const { dueno, empresaId } = await crearTaller(e.app);
    const notion = datos(await dueno.herramienta('mcp_servidor_activar', { catalogo: 'notion' }));
    expect(notion).toMatchObject({ catalogo: 'notion', estado: 'activo', operacionesNuevas: 'escritura', miCuenta: null });
    expect(datos(await dueno.herramienta('mcp_servidor_activar', { catalogo: 'notion' })).id).toBe(notion.id);
    expect(codigo(await dueno.herramienta('mcp_servidor_activar', { catalogo: 'otro' }))).toBe('no_encontrado');
    const empleado = await nuevoMiembro(e.app, empresaId);
    const visto = datos(await empleado.herramienta('mcp_servidores_listar', {})).items[0];
    expect(visto.url).toBe('https://mcp.notion.com');
  });

  it('agregar uno a medida muestra dónde se iniciará sesión, lo fija y la base no deja cambiarlo', async () => {
    const { dueno, empresaId } = await crearTaller(e.app);
    const { resumen } = await pedirConfirmacion(dueno, 'mcp_servidor_agregar', { nombre: 'Manual', url: e.sim.url });
    expect(resumen).toContain(`Quien lo conecte iniciará sesión en: ${e.sim.origen}`);
    expect(e.sim.peticiones.filter((p) => p.ruta === '/register').length).toBe(0);
    const id = await agregarServidor(dueno, e.sim, 'Manual');
    const [fila] = await comoPersona<{ emisor: string; operaciones_nuevas: string }>(e, empresaId, dueno.usuarioId, 'select emisor, operaciones_nuevas from core.mcp_servidores where id = $1', [id]);
    expect(fila).toEqual({ emisor: e.sim.origen, operaciones_nuevas: 'apagada' });
    for (const cambio of [`emisor = 'https://otro.ejemplo'`, `url = 'https://otro.ejemplo/mcp'`]) {
      await expect(comoPersona(e, empresaId, dueno.usuarioId, `update core.mcp_servidores set ${cambio} where id = $1`, [id])).rejects.toThrow(/no se cambian/);
    }
    expect(codigo(await dueno.herramienta('mcp_servidor_agregar', { nombre: 'Otra vez', url: e.sim.url }))).toBe('conflicto');
  });

  it('si el servidor empieza a anunciar otro inicio de sesión que el aprobado, no se conecta ni se registra allí', async () => {
    const { dueno } = await crearTaller(e.app);
    const servidorId = await agregarServidor(dueno, e.sim);
    const intruso = await ServidorMcpSimulado.iniciar();
    e.sim.o.autorizacionEn = intruso.origen;
    try {
      expect(codigo(await dueno.herramienta('mcp_cuenta_conectar', { servidorId, consentimiento: true }))).toBe('conflicto');
      expect(intruso.peticiones.filter((p) => p.ruta === '/register')).toEqual([]);
    } finally {
      e.sim.o.autorizacionEn = null;
      await intruso.cerrar();
    }
  });

  it('no acepta direcciones mal formadas, y un miembro con nivel completo no administra', async () => {
    const { dueno, empresaId } = await crearTaller(e.app);
    for (const url of ['ftp://x.pe/mcp', 'https://usuario:clave@x.pe/mcp', `${e.sim.url}?clave=1`]) {
      expect(codigo(await dueno.herramienta('mcp_servidor_agregar', { nombre: 'Malo', url })), url).toBe('solicitud_invalida');
    }
    const id = await agregarServidor(dueno, e.sim);
    const empleado = await nuevoMiembro(e.app, empresaId);
    expect(codigo(await empleado.herramienta('mcp_servidor_activar', { catalogo: 'notion' }))).toBe('sin_permiso');
    expect(codigo(await empleado.herramienta('mcp_servidor_agregar', { nombre: 'X', url: `${e.sim.origen}/otro` }))).toBe('sin_permiso');
    expect(codigo(await empleado.herramienta('mcp_servidor_editar', { id, estado: 'apagado' }))).toBe('sin_permiso');
    expect(codigo(await dueno.herramienta('mcp_servidor_editar', { id }))).toBe('argumentos_invalidos');
    expect(datos(await dueno.herramienta('mcp_servidor_editar', { id, estado: 'apagado' })).estado).toBe('apagado');
    expect(codigo(await empleado.herramienta('mcp_cuenta_conectar', { servidorId: id, consentimiento: true }))).toBe('conflicto');
  });
});

describe('la cuenta es de una persona', () => {
  it('conectar exige consentimiento; la credencial, el código y el state no salen en salidas ni auditoría', async () => {
    const { dueno, empresaId } = await crearTaller(e.app);
    const servidorId = await agregarServidor(dueno, e.sim);
    expect(codigo(await dueno.herramienta('mcp_cuenta_conectar', { servidorId }))).toBe('argumentos_invalidos');
    const { retorno } = await conectar(dueno, e.sim, servidorId);
    const salidas = JSON.stringify([
      datos(await dueno.herramienta('mcp_cuentas_listar', {})),
      datos(await dueno.herramienta('mcp_servidores_listar', {})),
    ]);
    const auditoria = JSON.stringify(await comoPersona(e, empresaId, dueno.usuarioId, 'select * from core.auditoria'));
    const secretos = [...e.sim.accesos, ...e.sim.refrescos.keys(), retorno.code, retorno.state];
    expect(secretos.length).toBeGreaterThanOrEqual(4);
    for (const secreto of secretos) {
      expect(salidas).not.toContain(secreto);
      expect(auditoria).not.toContain(secreto);
    }
    expect(auditoria).toContain('mcp_cuenta_completar');
    const [fila] = await comoPersona<{ credenciales_cifradas: string; estado: string }>(e, empresaId, dueno.usuarioId, 'select credenciales_cifradas, estado from core.mcp_cuentas');
    expect(fila!.estado).toBe('activa');
    for (const secreto of secretos) expect(fila!.credenciales_cifradas).not.toContain(secreto);
  });

  it('otra persona de la misma empresa no ve la cuenta ni la usa, tampoco en la base; la plataforma, nada', async () => {
    const t = await tallerListo(e);
    const otra = await nuevoMiembro(e.app, t.empresaId);
    expect(datos(await otra.herramienta('mcp_cuentas_listar', {})).items).toEqual([]);
    expect(datos(await otra.herramienta('mcp_servidores_listar', {})).items.find((s: any) => s.id === t.servidorId).miCuenta).toBeNull();
    const antes = llamadasA(e.sim, 'buscar');
    const r = await otra.herramienta('mcp_consultar', { servidorId: t.servidorId, operacion: 'buscar', argumentos: { consulta: 'x' } });
    expect(codigo(r)).toBe('conflicto');
    expect(llamadasA(e.sim, 'buscar')).toBe(antes);
    expect(codigo(await otra.herramienta('mcp_cuenta_quitar', { servidorId: t.servidorId }))).toBe('no_encontrado');
    for (const tabla of ['core.mcp_cuentas', 'core.mcp_autorizaciones']) {
      expect(await comoPersona(e, t.empresaId, otra.usuarioId, `select 1 from ${tabla}`), tabla).toEqual([]);
      expect((await comoPersona(e, t.empresaId, t.dueno.usuarioId, `select 1 from ${tabla}`)).length, tabla).toBeGreaterThan(0);
    }
    const sistema = abrirPool('sistema');
    try {
      const { rows } = await sistema.query(`
        select t, has_table_privilege(current_user, t, 'select') as lee, has_any_column_privilege(current_user, t, 'select') as columnas
        from unnest(array['core.mcp_servidores','core.mcp_operaciones','core.mcp_registros','core.mcp_cuentas','core.mcp_autorizaciones']) t`);
      expect(rows).toHaveLength(5);
      for (const f of rows) expect(f, f.t).toMatchObject({ lee: false, columnas: false });
    } finally {
      await sistema.end();
    }
  });

  it('una credencial copiada a la cuenta de otra persona no se descifra ni se usa', async () => {
    const t = await tallerListo(e);
    const otra = await nuevoMiembro(e.app, t.empresaId);
    await conectar(otra, e.sim, t.servidorId);
    const [ajena] = await comoPersona<{ c: string; v: number }>(e, t.empresaId, t.dueno.usuarioId, 'select credenciales_cifradas as c, clave_version as v from core.mcp_cuentas');
    await comoPersona(e, t.empresaId, otra.usuarioId, 'update core.mcp_cuentas set credenciales_cifradas = $1', [ajena!.c]);
    const antes = e.sim.peticiones.length;
    const r = await otra.herramienta('mcp_consultar', { servidorId: t.servidorId, operacion: 'buscar', argumentos: { consulta: 'x' } });
    expect(codigo(r)).toBe('conflicto');
    expect(r.cuerpo.error.mensaje).toContain('Vuelve a conectar');
    expect(e.sim.peticiones.length).toBe(antes);
  });
});

describe('el state sirve una sola vez', () => {
  it('dos vueltas a la vez: solo una canjea el código', async () => {
    const { dueno } = await crearTaller(e.app);
    const servidorId = await agregarServidor(dueno, e.sim);
    const inicio = datos(await dueno.herramienta('mcp_cuenta_conectar', { servidorId, consentimiento: true }));
    const retorno = e.sim.autorizar(inicio.urlDeAutorizacion);
    const antes = intercambios();
    const r = await Promise.all([dueno.herramienta('mcp_cuenta_completar', { retorno }), dueno.herramienta('mcp_cuenta_completar', { retorno })]);
    expect(r.map(codigo).sort()).toEqual(['conflicto', 'ok']);
    expect(intercambios() - antes).toBe(1);
    expect(codigo(await dueno.herramienta('mcp_cuenta_completar', { retorno }))).toBe('conflicto');
  });

  it('una ráfaga de vueltas con state falso no cuelga la API: todas responden y lo demás se sigue atendiendo (auditoría E2)', async () => {
    const { dueno } = await crearTaller(e.app);
    const aTiempo = <T>(p: Promise<T>, ms: number): Promise<T | 'colgada'> => Promise.race([p, new Promise<'colgada'>((r) => setTimeout(() => r('colgada'), ms).unref())]);
    // Cada vuelta retiene la conexión de su herramienta y pide OTRA para gastar el `state`: 40 a la vez agotaban el grupo (10).
    const rafaga = Promise.all(Array.from({ length: 40 }, (_, i) => dueno.herramienta('mcp_cuenta_completar', { retorno: { state: `falso-${i}`, code: 'x' } })));
    const otra = aTiempo(dueno.herramienta('mcp_servidores_listar', {}), 8_000);
    const respuestas = await aTiempo(rafaga, 10_000);
    expect(respuestas).not.toBe('colgada');
    const codigos = new Set((respuestas as Awaited<typeof rafaga>).map(codigo));
    expect([...codigos].every((c) => c === 'conflicto' || c === 'demasiados_intentos'), [...codigos].join(',')).toBe(true);
    expect(codigos.has('conflicto')).toBe(true);
    const lista = await otra;
    expect(lista).not.toBe('colgada');
    expect(codigo(lista as Awaited<ReturnType<typeof dueno.herramienta>>)).toBe('ok');
  });

  it('otra persona no lo consume; y un canje que falla lo deja gastado igual', async () => {
    const { dueno, empresaId } = await crearTaller(e.app);
    const servidorId = await agregarServidor(dueno, e.sim);
    const otra = await nuevoMiembro(e.app, empresaId);
    const inicio = datos(await dueno.herramienta('mcp_cuenta_conectar', { servidorId, consentimiento: true }));
    const retorno = e.sim.autorizar(inicio.urlDeAutorizacion);
    expect(codigo(await otra.herramienta('mcp_cuenta_completar', { retorno }))).toBe('conflicto');
    expect(codigo(await dueno.herramienta('mcp_cuenta_completar', { retorno: { ...retorno, code: 'codigo-falso' } }))).toBe('conflicto');
    expect(codigo(await dueno.herramienta('mcp_cuenta_completar', { retorno }))).toBe('conflicto');
    expect(datos(await dueno.herramienta('mcp_cuentas_listar', {})).items[0].estado).toBe('pendiente');
    const [fila] = await comoPersona<{ usada: boolean }>(e, empresaId, dueno.usuarioId, 'select usada_en is not null as usada from core.mcp_autorizaciones');
    expect(fila!.usada).toBe(true);
    await expect(comoPersona(e, empresaId, dueno.usuarioId, 'update core.mcp_autorizaciones set usada_en = null')).rejects.toThrow(/una vez/);
  });

  it('reusa el registro de Capaz ante el emisor y topa los intentos seguidos', async () => {
    const { dueno } = await crearTaller(e.app);
    const servidorId = await agregarServidor(dueno, e.sim);
    const registros = () => e.sim.peticiones.filter((p) => p.ruta === '/register').length;
    const antes = registros();
    const respuestas: string[] = [];
    for (let i = 0; i < 10; i++) respuestas.push(codigo(await dueno.herramienta('mcp_cuenta_conectar', { servidorId, consentimiento: true })));
    expect(respuestas.slice(0, 8)).toEqual(Array(8).fill('ok'));
    expect(respuestas.slice(8)).toEqual(['demasiados_intentos', 'demasiados_intentos']);
    expect(registros() - antes).toBe(1);
  });
});

describe('quitar y salir de la empresa', () => {
  it('cada quien quita su cuenta, aunque la empresa ya no tenga el módulo vigente', async () => {
    const t = await tallerListo(e);
    await darDeBajaModulo(t.empresaId, 'mcp');
    const r = await t.dueno.herramienta('mcp_consultar', { servidorId: t.servidorId, operacion: 'buscar', argumentos: { consulta: 'x' } });
    expect(codigo(r)).toBe('modulo_solo_lectura');
    expect(datos(await t.dueno.herramienta('mcp_cuenta_quitar', { servidorId: t.servidorId }))).toEqual({ quitada: true });
    expect(await comoPersona(e, t.empresaId, t.dueno.usuarioId, 'select 1 from core.mcp_cuentas')).toEqual([]);
    expect(await comoPersona(e, t.empresaId, t.dueno.usuarioId, 'select 1 from core.mcp_autorizaciones')).toEqual([]);
  });

  it('a quien se saca de la empresa se le borran sus cuentas; las de los demás siguen', async () => {
    const t = await tallerListo(e);
    const saliente = await nuevoMiembro(e.app, t.empresaId);
    await conectar(saliente, e.sim, t.servidorId);
    datos(await confirmar(t.dueno, 'miembro_quitar', { personaId: saliente.usuarioId }));
    await e.app.obtener(Relevo).procesarLote(new Date(Date.now() + 10_000), { empresaId: t.empresaId, desde: new Date(0) });
    expect(await comoPersona(e, t.empresaId, saliente.usuarioId, 'select 1 from core.mcp_cuentas')).toEqual([]);
    expect(await comoPersona(e, t.empresaId, saliente.usuarioId, 'select 1 from core.mcp_autorizaciones')).toEqual([]);
    expect(await comoPersona(e, t.empresaId, t.dueno.usuarioId, 'select 1 from core.mcp_cuentas')).toHaveLength(1);
  });
});

describe('el documento público de Capaz como cliente', () => {
  it('se lee sin sesión y no lleva secretos', async () => {
    const r = await fetch(`${e.app.url}/api/v1/mcp/cliente-oauth.json`);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({
      client_id: `${e.app.url}/api/v1/mcp/cliente-oauth.json`,
      client_name: 'Capaz ERP',
      redirect_uris: [`${e.app.origen}/conecta/retorno`],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
      application_type: 'web',
      client_uri: e.app.origen,
    });
  });
});
