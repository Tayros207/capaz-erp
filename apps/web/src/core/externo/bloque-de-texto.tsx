/** Texto de fuera (o para fuera) tal cual: sin formato, sin enlaces ni imágenes, con saltos de línea y desplazamiento. */
export function BloqueDeTexto({ etiqueta, texto }: { etiqueta: string; texto: string }) {
  return (
    <pre tabIndex={0} aria-label={etiqueta} className="max-h-72 min-w-0 overflow-auto rounded-control border border-borde bg-superficie-alta p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-texto [overflow-wrap:anywhere]">
      {texto}
    </pre>
  );
}
