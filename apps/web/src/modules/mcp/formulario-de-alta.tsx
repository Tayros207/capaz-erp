import { useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { CLAVE_MCP } from '../../core/externo/servidores.ts';
import { Boton } from '../../shared/ui/boton.tsx';
import { Campo } from '../../shared/ui/campo.tsx';
import { notificar } from '../../shared/ui/notificar.ts';
import { agregarServidor } from './api.ts';
import { mensajeDeFalloDeConexion } from './logica.ts';
import { Aviso } from './marco.tsx';

function useAlta() {
  const cliente = useQueryClient();
  const [nombre, setNombre] = useState('');
  const [url, setUrl] = useState('');
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);

  async function agregar(e: FormEvent) {
    e.preventDefault();
    if (ocupado) return;
    setOcupado(true);
    setFallo('');
    const r = await agregarServidor({ nombre: nombre.trim(), url: url.trim() });
    setOcupado(false);
    if ('cancelada' in r) return;
    if (r.ok && 'datos' in r) {
      setNombre('');
      setUrl('');
      void cliente.invalidateQueries({ queryKey: CLAVE_MCP });
      notificar('Plataforma agregada. Ahora conecta tu cuenta en «Mis conexiones» y revisa sus operaciones.', 'exito');
    } else if ('error' in r) setFallo(mensajeDeFalloDeConexion(r.error.codigo, r.error.mensaje));
  }

  return { nombre, setNombre, url, setUrl, fallo, ocupado, agregar };
}

/** Agregar una plataforma que no está en la lista, por su dirección. Antes de guardar se ve dónde se iniciará sesión. */
export function FormularioDeAlta() {
  const a = useAlta();
  return (
    <section aria-labelledby="alta" className="rounded-tarjeta border border-borde bg-superficie p-4 shadow-tarjeta">
      <h2 id="alta" className="font-titulo text-base font-semibold text-texto">Agregar otra plataforma por su dirección</h2>
      <p className="mt-1 text-sm text-texto-suave">Solo con una dirección en la que confíes: lo que la gente consulte o apruebe se enviará ahí. Antes de guardar verás en qué sitio se iniciará sesión.</p>
      <form className="mt-3 flex flex-col gap-3" onSubmit={(e) => void a.agregar(e)}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Campo etiqueta="Nombre" value={a.nombre} onChange={(e) => a.setNombre(e.target.value)} maxLength={80} required placeholder="Manual del taller" />
          <Campo etiqueta="Dirección" value={a.url} onChange={(e) => a.setUrl(e.target.value)} maxLength={2000} required inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://mcp.ejemplo.com/mcp" ayuda="La dirección de conexión que te dio la plataforma. Suele terminar en «/mcp»." />
        </div>
        {a.fallo ? <Aviso tono="peligro">{a.fallo}</Aviso> : null}
        <Boton type="submit" variante="primario" className="self-start" cargando={a.ocupado} disabled={!a.nombre.trim() || !a.url.trim()}>Revisar y agregar</Boton>
      </form>
    </section>
  );
}
