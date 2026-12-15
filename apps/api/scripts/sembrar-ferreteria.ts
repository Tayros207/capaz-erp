import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { variable } from './config.ts';
import { plataforma } from './plataforma.ts';
import { leerEntorno } from './demo/entorno.ts';
import { nuevoCtx } from './demo/ferreteria/base.ts';
import { cargar, escribibles, informe, MODULOS } from './demo/ferreteria/todo.ts';
import { Sesion } from './demo/http.ts';

// `pnpm --filter api db:sembrar-ferreteria -- --empresa "Mi Ferretería" [--api https://…]`: carga datos de prueba
// en cascada en UNA empresa que ya existe, entrando con la cuenta de su dueño. Ver docs/DATOS-DE-PRUEBA.md.

const LOCALES = ['localhost', '127.0.0.1', '::1', '[::1]'];
const log = (m: string): void => console.log(m);
const simple = (t: string): string => t.toLowerCase().replace(/\s+/g, '');

const opcion = (nombre: string): string | undefined => {
  const i = process.argv.indexOf(`--${nombre}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

/** Pregunta por consola; con `oculta`, lo tecleado no se ve (contraseña). */
async function preguntar(texto: string, oculta = false): Promise<string> {
  if (!process.stdin.isTTY) throw new Error(`Falta un dato y no hay consola para preguntarlo: ${texto}`);
  let mudo = false;
  const salida = new Writable({ write: (trozo, _c, listo) => (mudo || process.stdout.write(trozo), listo()) });
  const rl = createInterface({ input: process.stdin, output: salida, terminal: true });
  const respuesta = rl.question(texto);
  mudo = oculta;
  const valor = (await respuesta).trim();
  rl.close();
  if (oculta) process.stdout.write('\n');
  return valor;
}

/** Solo INICIA sesión: nunca registra una cuenta (un correo mal escrito no debe crear otra). */
async function entrar(api: string, origen: string): Promise<Sesion> {
  const s = new Sesion(api, origen);
  const email = process.env.CAPAZ_CORREO ?? (await preguntar('Correo de tu cuenta: '));
  const password = process.env.CAPAZ_CLAVE ?? (await preguntar('Contraseña (no se muestra): ', true));
  const r = await s.auth('/sign-in/email', { email, password });
  if (r.estado !== 200) throw new Error(`No se pudo iniciar sesión (${r.estado}). Revisa el correo y la contraseña.`);
  return s;
}

/** La empresa se elige por nombre exacto entre las tuyas; contra un servidor remoto se confirma escribiéndolo otra vez. */
async function elegirEmpresa(s: Sesion, remoto: boolean): Promise<string> {
  const yo = await s.yo();
  const empresas: { id: string; nombre: string }[] = yo?.empresas ?? [];
  const nombre = opcion('empresa') ?? (await preguntar(`Tus empresas: ${empresas.map((e) => `«${e.nombre}»`).join(', ')}\n¿En cuál cargo los datos? `));
  const parecidas = empresas.filter((e) => simple(e.nombre) === simple(nombre));
  const empresa = empresas.find((e) => e.nombre === nombre) ?? (parecidas.length === 1 ? parecidas[0] : undefined);
  if (!empresa) throw new Error(`No tienes una empresa llamada «${nombre}». Las tuyas: ${empresas.map((e) => e.nombre).join(', ') || 'ninguna'}.`);
  if (remoto && !process.argv.includes('--si')) {
    log('\nOJO: es un servidor desplegado. Lo que se cargue queda en el historial y no se puede borrar registro por registro.');
    if ((await preguntar(`Para continuar escribe otra vez «${empresa.nombre}»: `)) !== empresa.nombre) throw new Error('No se confirmó. No se cargó nada.');
  }
  await s.activarEmpresa(empresa.id);
  return empresa.id;
}

/** Las conexiones de la plataforma: las locales, o las `NEON_*` del `.env` para el servidor publicado. */
const urlsDePlataforma = (remoto: boolean) =>
  remoto ? { auth: variable('NEON_DATABASE_URL_AUTH'), sistema: variable('NEON_DATABASE_URL_SISTEMA'), app: variable('NEON_DATABASE_URL_APP') } : leerEntorno().urls;

/** Si la persona acepta, activa en prueba de 30 días lo que le falte a la empresa que eligió. */
async function activar(empresaId: string, faltan: string[], remoto: boolean): Promise<void> {
  const donde = remoto ? ' en la base publicada (Neon)' : '';
  const pregunta = `\nTu empresa no tiene activos: ${faltan.join(', ')}. ¿Los activo en prueba de 30 días${donde}? [S/n] `;
  const acepta = process.argv.includes('--activar') || (process.stdin.isTTY && !/^n/i.test(await preguntar(pregunta)));
  if (!acepta) return;
  const urls = urlsDePlataforma(remoto);
  for (const modulo of faltan) {
    const r = await plataforma('activar', { empresa: empresaId, modulo, 'prueba-dias': '30' }, urls).catch((e: unknown) => `⚠ ${modulo}: ${e instanceof Error ? e.message : String(e)}`);
    log(`  ${r}`);
  }
}

async function modulosEscribibles(s: Sesion, empresaId: string, remoto: boolean): Promise<Set<string>> {
  const faltantes = (activos: Set<string>) => MODULOS.filter((m) => !activos.has(m));
  let activos = await escribibles(s);
  if (faltantes(activos).length) {
    await activar(empresaId, faltantes(activos), remoto).catch((e: unknown) => log(`  ⚠ no se pudo activar: ${e instanceof Error ? e.message : String(e)}`));
    activos = await escribibles(s);
  }
  const faltan = faltantes(activos);
  if (faltan.length) log(`\nSin estos módulos se omite su parte: ${faltan.join(', ')}. Actívalos en la consola /plataforma y vuelve a correr esto.`);
  return activos;
}

async function main(): Promise<void> {
  const api = (opcion('api') ?? 'http://localhost:3001').replace(/\/$/, '');
  const url = new URL(api);
  const remoto = !LOCALES.includes(url.hostname);
  if (remoto && url.protocol !== 'https:') throw new Error('Un servidor remoto se usa solo por https.');
  const salud = await fetch(`${api}/api/health`).catch(() => null);
  if (!salud?.ok) throw new Error(`La API no responde en ${api}. En local: pnpm --filter api build && pnpm --filter api start.`);
  const s = await entrar(api, opcion('origen') ?? (remoto ? url.origin : 'http://localhost:5173'));
  const empresaId = await elegirEmpresa(s, remoto);
  const c = nuevoCtx(s, await modulosEscribibles(s, empresaId, remoto), log);
  await cargar(c);
  informe(c);
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
