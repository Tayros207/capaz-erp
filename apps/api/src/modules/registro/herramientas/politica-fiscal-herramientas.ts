import { exito } from '@capaz/shared';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { guardarPoliticaFiscal, leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { MODULO } from './comun.js';

// La política fiscal de la empresa: lo que cambia de una empresa a otra. Se lee en cada pantalla de comprobantes y de declaración;
// se cambia pocas veces, en Ajustes. Los comprobantes ya anotados no se tocan: la política rige lo que se anota y se calcula desde ahora.

const AUDITAR = (_a: unknown, d: { regimen: string } | null) => ({ entidadTipo: 'politica_fiscal', resumen: { regimen: d?.regimen ?? null } });

export const politicaFiscalVer = definirHerramienta('politica_fiscal_ver', {
  modulo: MODULO,
  permiso: 'registro:ver',
  criticidad: 'lectura',
  ayuda: {
    titulo: 'Ver la política fiscal de la empresa',
    paraQueSirve: 'Muestra el régimen, la tasa de IGV, el pago a cuenta de renta, cuántos meses se tiene para declarar una compra y cómo se reconoce el tipo de comprobante por su serie.',
    cuandoUsarla: 'Antes de anotar comprobantes o de calcular la declaración del mes. Si la empresa no la guardó nunca, devuelve los valores de partida.',
    campos: [],
    ejemploTecleado: 'ver mi política fiscal',
    ejemploHablado: 'en qué régimen estamos y qué tasa de renta usamos',
    erroresComunes: ['«personalizada» en falso quiere decir que todavía rigen los valores de partida: nadie guardó la política de esta empresa.'],
    relacionadas: ['politica_fiscal_guardar', 'comprobantes_listar'],
  },
  async ejecutar(_args, ctx, tx) {
    return exito(await leerPoliticaFiscal(tx, ctx));
  },
});

export const politicaFiscalGuardar = definirHerramienta('politica_fiscal_guardar', {
  modulo: MODULO,
  permiso: 'registro:configurar',
  criticidad: 'normal',
  idempotente: true,
  ayuda: {
    titulo: 'Guardar la política fiscal de la empresa',
    paraQueSirve: 'Fija el régimen, la tasa de IGV, el pago a cuenta de renta, el plazo para declarar una compra y las reglas que reconocen el tipo de comprobante por su serie.',
    cuandoUsarla: 'Al empezar a usar los comprobantes o cuando el contador cambia algo (régimen, tasa de renta, una serie que se trata distinto).',
    campos: [
      { nombre: 'regimen', queSeAnota: 'nrus, rer, rmt o general.', ejemplo: 'rmt' },
      { nombre: 'tasaDeRentaMilesimas', queSeAnota: 'Pago a cuenta de renta en milésimas de punto (1 % = 1000). Nulo usa el del régimen.', ejemplo: '1500' },
      { nombre: 'tasaIgvMilesimas', queSeAnota: 'IGV en milésimas de punto (18 % = 18000).', ejemplo: '18000' },
      { nombre: 'mesesParaUsarCredito', queSeAnota: 'Meses después de la emisión en que todavía se puede declarar una compra (1 a 12).', ejemplo: '12' },
      { nombre: 'reglasDeSerie', queSeAnota: 'Lista de {prefijo, tipo}: las series que empiezan con el prefijo son de ese tipo.', ejemplo: '[{"prefijo":"FCT","tipo":"00"}]' },
    ],
    ejemploTecleado: 'pasar la empresa a régimen especial con renta de 1.5 %',
    ejemploHablado: 'cambia el régimen a especial y la renta a uno punto cinco',
    erroresComunes: ['Se guarda entera: manda todos los campos, no solo el que cambia.', 'Solo quien configura Finanzas puede cambiarla.'],
    relacionadas: ['politica_fiscal_ver'],
  },
  auditar: AUDITAR,
  async ejecutar(args, ctx, tx) {
    return exito(await guardarPoliticaFiscal(tx, ctx, args));
  },
});
