import { useEffect, useEffectEvent } from 'react';
import { useSearchParams } from 'react-router';

/**
 * Abre un formulario cuando se llega con `?nuevo=<valor>` (desde «Nuevo» o el Inicio) y quita la marca de la dirección,
 * para que al recargar o volver atrás no se abra solo. Con `activo` en falso (sin permiso) no hace nada.
 */
export function useAbrirPorEnlace(valores: readonly string[], activo: boolean, abrir: (valor: string) => void): void {
  const [parametros, setParametros] = useSearchParams();
  const pedido = parametros.get('nuevo');
  const alAbrir = useEffectEvent(abrir);
  const admitidos = valores.join(',');
  useEffect(() => {
    if (!activo || pedido === null || !admitidos.split(',').includes(pedido)) return;
    alAbrir(pedido);
    setParametros((p) => { p.delete('nuevo'); return p; }, { replace: true });
  }, [activo, pedido, admitidos, setParametros]);
}
