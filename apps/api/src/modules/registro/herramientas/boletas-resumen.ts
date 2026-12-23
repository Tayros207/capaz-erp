import { elGastoCambiaLaRenta, exito, resumirBoletas } from '@capaz/shared';
import type { RegistroDeDocumentosDeCompra } from '../../../core/documentos-de-compra/registro-de-documentos.js';
import { hoyDeLaEmpresa } from '../../../core/empresas/hoy.js';
import { definirHerramienta } from '../../../core/herramientas/tipos.js';
import { leerPoliticaFiscal } from '../repositories/politica-fiscal.repository.js';
import { exigirAlcanceTotal, MODULO } from './comun.js';
import { avisosDeLibros, comprasDelAnio, leerLibros } from './libros.js';

// Las boletas de compra del año: cuáles sirven como gasto y cuánto queda del tope. Es una estimación: el criterio final es del contador.

export const crearBoletasDeCompraResumen = (documentos: RegistroDeDocumentosDeCompra) =>
  definirHerramienta('boletas_de_compra_resumen', {
    modulo: MODULO,
    permiso: 'registro:ver',
    criticidad: 'lectura',
    ayuda: {
      titulo: 'Ver las boletas de compra del año',
      paraQueSirve: 'Suma las boletas y tickets de compra del año (los anotados en Comprobantes y los de Compras), dice cuáles sirven como gasto y cuánto queda del tope: 6 % de lo comprado con comprobantes que sí dan gasto, y nunca más de 200 UIT. Es una estimación.',
      cuandoUsarla: 'Para saber si te conviene seguir comprando con boleta o pedir factura.',
      campos: [{ nombre: 'anio', queSeAnota: 'Año (opcional: el actual).', ejemplo: '2026' }],
      ejemploTecleado: 'boletas de compra del 2026',
      ejemploHablado: 'cuántas boletas de compra me sirven como gasto este año',
      erroresComunes: ['Una boleta solo sirve como gasto si el proveedor está marcado como Nuevo RUS en su ficha y salió con el RUC de la empresa.', 'En el Régimen Especial y en el Nuevo RUS el gasto no cambia la renta.', 'Tu acceso es solo a tus propios registros: esta cuenta suma lo de toda la empresa.'],
      relacionadas: ['comprobantes_listar', 'politica_fiscal_ver'],
    },
    async ejecutar(args, ctx, tx) {
      const sinAlcance = exigirAlcanceTotal(ctx);
      if (sinAlcance) return sinAlcance;
      const anio = args.anio ?? (await hoyDeLaEmpresa(tx)).anio;
      const politica = await leerPoliticaFiscal(tx, ctx);
      const libros = await leerLibros(tx, ctx, documentos, anio);
      const r = resumirBoletas(comprasDelAnio(libros, anio), anio);
      return exito({
        anio,
        estimado: true as const,
        regimen: politica.regimen,
        regimenConfirmado: politica.personalizada,
        elGastoCambiaLaRenta: elGastoCambiaLaRenta(politica.regimen),
        compras: libros.compras,
        ...r,
        avisos: [
          ...avisosDeLibros(libros),
          ...(r.uitDelAnio ? [] : [`La UIT de ${anio} no está cargada: se usó la de ${r.uitAnio}.`]),
          ...(politica.personalizada ? [] : ['Nadie guardó el régimen de la empresa: se usa el de partida. Confírmalo con tu contador en Ajustes › Comprobantes.']),
        ],
      });
    },
  });
