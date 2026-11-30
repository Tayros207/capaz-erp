// Color de cada módulo (clases completas para que Tailwind las vea). `FONDO` para fichas macizas; `SUAVE` para el icono del menú.
export const FONDO_DE_ACENTO: Record<string, string> = {
  esmeralda: 'bg-acento-esmeralda', cian: 'bg-acento-cian', ambar: 'bg-acento-ambar', rosa: 'bg-acento-rosa', gris: 'bg-acento-gris',
};

export const SUAVE_DE_ACENTO: Record<string, string> = {
  esmeralda: 'bg-acento-esmeralda/15 text-acento-esmeralda', cian: 'bg-acento-cian/15 text-acento-cian', ambar: 'bg-acento-ambar/20 text-acento-ambar',
  rosa: 'bg-acento-rosa/15 text-acento-rosa', gris: 'bg-acento-gris/15 text-acento-gris',
};
