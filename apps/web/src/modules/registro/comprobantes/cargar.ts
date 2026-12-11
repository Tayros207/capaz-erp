import type { Yo } from '@capaz/shared';
import { cargarExtras } from '../contador/cargar.ts';
import type { Datos } from '../contador/cargar.ts';
import type { Extras } from '../contador/extras.ts';

// Lo que necesita la pantalla de Comprobantes: los comprobantes anotados (con el plazo de declaración), los pedidos del mes,
// las facturas de Compras y los documentos de los contactos. Es lo mismo que lee la declaración, sin el dinero de Finanzas.

const SIN_DINERO: Datos = { movimientos: [], deudas: [], completo: true };

export const cargarComprobantes = (mes: string, yo: Yo): Promise<Extras> => cargarExtras(mes, SIN_DINERO, yo, true);
