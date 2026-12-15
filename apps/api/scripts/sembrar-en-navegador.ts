// La misma carga de ferretería, para pegar en la consola del navegador: usa la sesión que la persona ya tiene
// abierta, así que no necesita contraseña. Se empaqueta con esbuild (ver docs/DATOS-DE-PRUEBA.md).
import { nuevoCtx } from './demo/ferreteria/base.ts';
import { cargar, escribibles, informe, MODULOS } from './demo/ferreteria/todo.ts';
import { Sesion } from './demo/http.ts';

/** Lo fija el empaquetado: el script solo corre en la sesión de esa cuenta. */
declare const CORREO_ESPERADO: string;

const log = (m: string): void => console.log(m);

async function main(): Promise<void> {
  const s = new Sesion(location.origin, location.origin);
  const yo = await s.yo();
  if (!yo?.empresa) return alert('Inicia sesión y abre tu empresa antes de pegar esto. No se cargó nada.');
  if (yo.usuario.correo !== CORREO_ESPERADO) return alert(`Esta sesión es de ${yo.usuario.correo}, no de ${CORREO_ESPERADO}. No se cargó nada.`);
  const activos = await escribibles(s);
  const faltan = MODULOS.filter((m) => !activos.has(m));
  log(`Empresa «${yo.empresa.nombre}» · id ${yo.empresa.id}`);
  const aviso = faltan.length ? `\n\nFALTAN MÓDULOS: ${faltan.join(', ')}. Su parte NO se cargará.` : '';
  if (!confirm(`Voy a cargar datos de prueba en «${yo.empresa.nombre}». No se pueden borrar registro por registro.${aviso}\n\n¿Continuar?`)) return log('Cancelado. No se cargó nada.');
  const c = nuevoCtx(s, activos, log);
  await cargar(c);
  informe(c);
  log('\nTERMINADO.');
}

void main();
