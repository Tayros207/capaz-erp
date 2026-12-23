import { exito } from '@capaz/shared';
import type { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import type { RegistroDePedidosDelPeriodo } from '../../../core/pedidos-del-periodo/registro-de-pedidos.js';
import { leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { exigirAlcanceTotal, MODULO } from './comun.js';
import { leerLibros } from './libros.js';
import { estimarElMes, sumarElAnio } from './tributos-lectura.js';

// Cuánto va de impuestos: ESTIMACIONES. Ninguna declara ni paga, y si faltan ventas por anotar no dan cifra.

export const crearTributosEstimar = (documentos: RegistroDeDocumentosDeCompra, pedidos: RegistroDePedidosDelPeriodo) =>
  definirHerramienta('tributos_estimar', {
    modulo: MODULO,
    permiso: 'registro:reportes',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Estimar los tributos de un mes',
      paraQueSirve: 'Estima el IGV y el pago a cuenta de renta de un mes con los comprobantes anotados, dice hasta cuándo se declara y qué tan completo está el dato. Si faltan ventas por anotar no da una cifra: dice qué falta. No declara ni paga nada.',
      cuandoUsarla: 'Para saber cuánto va de IGV y de renta en el mes, o cuánto tocaría pagar de un mes que ya terminó.',
      campos: [
        { nombre: 'mes', queSeAnota: 'Mes que se declara, AAAA-MM (opcional: el actual).', ejemplo: '2026-12' },
        { nombre: 'saldoAFavorCentimos', queSeAnota: 'Saldo a favor de IGV de la declaración anterior, en céntimos (opcional: 0). Capaz no lo conoce.', ejemplo: '15000' },
      ],
      ejemploTecleado: 'cuánto va de IGV en diciembre',
      ejemploHablado: 'cuánto me tocaría pagar de impuestos este mes',
      erroresComunes: ['Si el estado es «incompleto» no hay cifra: anota las ventas que faltan en Comprobantes.', 'La cifra lleva siempre su sello «Estimado»: la oficial es la del formulario de SUNAT.', 'Tu acceso es solo a tus propios registros: esta cuenta suma lo de toda la empresa.'],
      relacionadas: ['tributos_analizar', 'tributos_acumulado', 'boletas_de_compra_resumen', 'comprobantes_listar', 'politica_fiscal_ver'],
    },
    auditar: (a, d) => ({ entidadTipo: 'tributos', resumen: { mes: d?.mes ?? a.mes ?? null, estado: d?.estado ?? null } }),
    async ejecutar(args, ctx, tx) {
      const sinAlcance = exigirAlcanceTotal(ctx);
      if (sinAlcance) return sinAlcance;
      const hoy = (await hoyDeLaEmpresa(tx)).dia;
      const mes = args.mes ?? hoy.slice(0, 7);
      const politica = await leerPoliticaFiscal(tx, ctx);
      const libros = await leerLibros(tx, ctx, documentos, Number(mes.slice(0, 4)));
      return exito(await estimarElMes(tx, ctx, pedidos, { libros, politica, hoy }, { mes, saldoAFavorCentimos: args.saldoAFavorCentimos }));
    },
  });

export const crearTributosAcumulado = (documentos: RegistroDeDocumentosDeCompra) =>
  definirHerramienta('tributos_acumulado', {
    modulo: MODULO,
    permiso: 'registro:reportes',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Ver el año contra los topes del régimen',
      paraQueSirve: 'Suma lo vendido y lo comprado en el año según los comprobantes anotados y dice cuánto se lleva del tope del régimen tributario (y de las 300 UIT del MYPE Tributario). Es una estimación.',
      cuandoUsarla: 'Para saber si la empresa se acerca al tope de su régimen o si la renta deja de ser 1 %.',
      campos: [{ nombre: 'anio', queSeAnota: 'Año (opcional: el actual).', ejemplo: '2026' }],
      ejemploTecleado: 'cuánto llevamos vendido del tope del régimen',
      ejemploHablado: 'estamos cerca del límite del régimen este año',
      erroresComunes: ['Si hay meses sin ventas anotadas, la suma es un mínimo: el año real puede ser mayor.', 'El régimen se cambia en Ajustes › Comprobantes, con lo que diga el contador.', 'Tu acceso es solo a tus propios registros: esta cuenta suma lo de toda la empresa.'],
      relacionadas: ['tributos_estimar', 'politica_fiscal_ver'],
    },
    async ejecutar(args, ctx, tx) {
      const sinAlcance = exigirAlcanceTotal(ctx);
      if (sinAlcance) return sinAlcance;
      const hoy = await hoyDeLaEmpresa(tx);
      const anio = args.anio ?? hoy.anio;
      const politica = await leerPoliticaFiscal(tx, ctx);
      return exito(sumarElAnio({ libros: await leerLibros(tx, ctx, documentos, anio), politica, hoy: hoy.dia }, anio));
    },
  });
