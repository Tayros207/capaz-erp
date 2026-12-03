import { lineasDelEncabezado, partirTitulo, type DatosDeEmpresaImpresion } from './logica-impresion.ts';

type Props = { titulo: string; empresa: DatosDeEmpresaImpresion; vigencia?: string | null };

/** Membrete de la empresa a la izquierda; a la derecha, el recuadro que dice qué documento es y hasta cuándo vale. */
export function EncabezadoDeDocumento({ titulo, empresa, vigencia }: Props) {
  const { tipo, numero, detalle } = partirTitulo(titulo);
  return (
    <header className="doc-encabezado">
      <div className="doc-empresa">
        {empresa.logoDataUrl && <img src={empresa.logoDataUrl} alt="Logo de la empresa" />}
        <div className="min-w-0">
          <p className="doc-razon">{empresa.razonSocial ?? 'Empresa sin nombre'}</p>
          {lineasDelEncabezado(empresa).map((linea) => (
            <p key={linea} className="doc-dato">{linea}</p>
          ))}
        </div>
      </div>
      <div className="doc-caja">
        <h1>
          <span className="doc-tipo">{tipo}</span> {numero && <span className="doc-numero">{numero}</span>}
        </h1>
        {detalle && <p className="doc-detalle">{detalle}</p>}
        {vigencia && <p className="doc-vigencia">{vigencia}</p>}
      </div>
    </header>
  );
}
