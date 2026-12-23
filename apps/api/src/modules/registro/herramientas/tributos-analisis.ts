import { analizarTributos, entradaDeEscenarios, exito, simularTributos } from '@capaz/shared';
import type { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta, type ContextoDeHerramienta } from '../../../core/herramientas/tipos.js';
import type { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import type { Transaccion } from '../../../infra/database/con-empresa.js';
import { leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { exigirAlcanceTotal, MODULO } from './comun.js';
import { leerLibros } from './libros.js';
import { entradaDelAnalisis } from './tributos-lectura.js';

// El análisis de los tributos y su simulador: leen y calculan. Ninguno declara, paga ni guarda nada.

const ERRORES = ['Un escenario con rótulo «Proyección» no es lo que se declara: dilo al dar su cifra.', 'Si un escenario no tiene cifra, su «motivo» dice por qué: no la deduzcas de otros datos.', 'Tu acceso es solo a tus propios registros: esta cuenta suma lo de toda la empresa.'];
const CAMPO_MES = { nombre: 'mes', queSeAnota: 'Mes que se declara, AAAA-MM (opcional: el actual).', ejemplo: '2026-12' };
const CAMPO_SALDO = { nombre: 'saldoAFavorCentimos', queSeAnota: 'Saldo a favor de IGV de la declaración anterior, en céntimos (opcional: 0). Capaz no lo conoce.', ejemplo: '15000' };

async function leer(tx: Transaccion, ctx: ContextoDeHerramienta, f: { documentos: RegistroDeDocumentosDeCompra; pedidos: RegistroDePedidosDelPeriodo }, args: { mes?: string | undefined; saldoAFavorCentimos: number; conDias: boolean }) {
  const hoy = (await hoyDeLaEmpresa(tx)).dia;
  const mes = args.mes ?? hoy.slice(0, 7);
  const politica = await leerPoliticaFiscal(tx, ctx);
  const libros = await leerLibros(tx, ctx, f.documentos, Number(mes.slice(0, 4)));
  return { politica, entrada: await entradaDelAnalisis(tx, ctx, f.pedidos, { libros, politica, hoy }, { mes, saldoAFavorCentimos: args.saldoAFavorCentimos, conDias: args.conDias }) };
}

export const crearTributosAnalizar = (documentos: RegistroDeDocumentosDeCompra, pedidos: RegistroDePedidosDelPeriodo) =>
  definirHerramienta('tributos_analizar', {
    modulo: MODULO,
    permiso: 'registro:reportes',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Analizar los tributos de un mes',
      paraQueSirve: 'Responde cuánto tocaría pagar de IGV y renta en un mes con tres escenarios (con lo anotado, si se factura todo lo vendido y proyectado al cierre), cuándo vence, qué tan completo está el dato, los últimos doce meses y lecturas en lenguaje sencillo. No declara ni paga nada.',
      cuandoUsarla: 'Cuando preguntan cuánto me toca pagar, cómo cerraría el mes, qué pesa más o qué falta facturar o anotar.',
      campos: [CAMPO_MES, CAMPO_SALDO, { nombre: 'conDias', queSeAnota: 'true para recibir también lo vendido día por día, para un gráfico (opcional: false).', ejemplo: 'false' }],
      ejemploTecleado: 'cuánto me toca pagar de impuestos este mes y cómo cerraría',
      ejemploHablado: 'a este ritmo cuánto voy a pagar de impuestos en diciembre',
      erroresComunes: ERRORES,
      relacionadas: ['tributos_simular', 'tributos_estimar', 'tributos_acumulado', 'boletas_de_compra_resumen'],
    },
    auditar: (a, d) => ({ entidadTipo: 'tributos', resumen: { mes: d?.mes ?? a.mes ?? null, principal: d?.principal ?? null } }),
    async ejecutar(args, ctx, tx) {
      const sinAlcance = exigirAlcanceTotal(ctx);
      if (sinAlcance) return sinAlcance;
      return exito(analizarTributos((await leer(tx, ctx, { documentos, pedidos }, args)).entrada));
    },
  });

export const crearTributosSimular = (documentos: RegistroDeDocumentosDeCompra, pedidos: RegistroDePedidosDelPeriodo) =>
  definirHerramienta('tributos_simular', {
    modulo: MODULO,
    permiso: 'registro:reportes',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Simular cuánto se pagaría de tributos',
      paraQueSirve: 'Calcula cuánto cambiaría lo que toca pagar si se vende un monto más y se compra otro, con factura o con boleta. Es un ejercicio: no guarda nada.',
      cuandoUsarla: 'Para preguntas como «si vendo 5,000 más y compro 2,000 con factura, cuánto pago».',
      campos: [
        CAMPO_MES, CAMPO_SALDO,
        { nombre: 'partida', queSeAnota: 'Sobre qué se simula: anotado, facturando_todo (por defecto), proyeccion o cero.', ejemplo: 'facturando_todo' },
        { nombre: 'ventaCentimos', queSeAnota: 'Lo que se vendería de más, con IGV incluido, en céntimos.', ejemplo: '500000' },
        { nombre: 'compraCentimos', queSeAnota: 'Lo que se compraría de más, con IGV incluido, en céntimos. Responde las dos formas: con factura y con boleta.', ejemplo: '200000' },
      ],
      ejemploTecleado: 'si vendo 5000 más y compro 2000 con factura, cuánto pago de impuestos',
      ejemploHablado: 'cuánto pagaría si vendo cinco mil soles más',
      erroresComunes: ERRORES,
      relacionadas: ['tributos_analizar', 'tributos_estimar'],
    },
    async ejecutar(args, ctx, tx) {
      const sinAlcance = exigirAlcanceTotal(ctx);
      if (sinAlcance) return sinAlcance;
      const { entrada, politica } = await leer(tx, ctx, { documentos, pedidos }, { ...args, conDias: false });
      return exito(simularTributos(entradaDeEscenarios(entrada).entrada, { partida: args.partida, ventaCentimos: args.ventaCentimos, compraCentimos: args.compraCentimos, tasaIgvMilesimas: politica.tasaIgvMilesimas }));
    },
  });
