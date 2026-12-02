import { useState } from 'react';
import { HojaNuevoCliente } from '../../../core/clientes/hoja-nuevo-cliente.tsx';
import { SelectorDeRegistro, type Opcion } from '../../../shared/ui/selector-de-registro.tsx';
import { buscarContactos } from '../api.ts';

/** Quién compra. Si todavía no está anotado, se crea aquí mismo sin perder la cuenta. */
export function ClienteDeLaVenta({ etiqueta, valor, alCambiar }: { etiqueta: string; valor: Opcion | null; alCambiar: (o: Opcion | null) => void }) {
  const [nuevo, setNuevo] = useState<string | null>(null);
  const elegir = (_id: string, opcion: Opcion) => {
    setNuevo(null);
    alCambiar(opcion);
  };
  return (
    <>
      <SelectorDeRegistro etiqueta={etiqueta} valor={valor} alCambiar={alCambiar} buscar={buscarContactos} textoSinResultados="Ningún cliente se parece a eso" alCrear={setNuevo} textoCrear="Crear cliente" />
      <HojaNuevoCliente compacto abierto={nuevo !== null} nombreInicial={nuevo ?? ''} alCerrar={() => setNuevo(null)} alCrear={elegir} alAbrirExistente={elegir} />
    </>
  );
}
