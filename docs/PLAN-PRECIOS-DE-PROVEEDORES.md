# Precios de compra de insumos y servicios · evaluación y propuesta

Fecha: 2026-12-14 · Estado: **fase 1 construida y en producción (migración `0050` en Neon)**; las fases 2 y 3, sin aprobar.

## Lo que se pide

Un lugar donde guardar lo que cuesta cada insumo y servicio (papel couché, folcote, plastificado, impresión en medio pliego…), cargar el Excel de un proveedor entero y usar esos precios al cotizar y al hacer órdenes de compra. Es un **catálogo de precios**, no el stock: las cantidades siguen en Inventario.

## Lo que ya hay

| Dónde | Qué guarda | Para este pedido falta |
|---|---|---|
| Productos (`core.productos` y su ficha) | Nombre, producto o servicio, unidad, precio de **venta**, un solo costo, categoría, marca, otras unidades con su equivalencia | Varios proveedores, fecha del precio, moneda |
| Clientes (`core.clientes`) | Proveedores (tipo `proveedor` o `ambos`) y su moneda | Nada |
| Cotizador → Taller → Tarifas | Costo de material, planchas, impresión y acabados; lo usa la cotización por partes | Proveedor, importación, uso en compras |
| Cotizador → Lista de precios | Precio de **venta** por cantidad (100, 1 000, 5 000) | No es para costos |
| Compras → Costos por artículo | Lo ya comprado, por proveedor | Solo existe después de comprar |
| Importar CSV | Solo clientes y productos, hasta 1 000 filas | Proveedor, costo, `.xlsx` |

Comprobado en el código:

- Al elegir un producto en una línea de compra se llenan nombre, unidad e IGV, **no el costo** (`apps/web/src/modules/compras/logica.ts`, `conProducto`).
- La fila de una cotización por partes **copia** el costo de la tarifa (`cuadro-comandos-lineas.ts`), así que cambiar un precio no altera lo ya cotizado.
- Las órdenes de compra no tienen columna de moneda; las facturas de compra sí.

## Propuesta: ampliar Productos, sin módulo nuevo

Cotizador y Compras necesitan el mismo dato y un módulo no puede importar a otro (AGENTS.md, regla 7). Por eso va en `core`, junto a Productos.

**Un artículo, muchos precios.** «Couché 150 g 70 × 100» es un producto; cada proveedor le pone su precio. Cada gramaje y medida es un producto distinto. Los servicios tercerizados son productos de tipo `servicio`.

Tabla nueva `core.precios_proveedor`:

- producto y proveedor;
- código y descripción tal como los escribe el proveedor;
- presentación (resma, paquete, millar, pliego, kg) y cuántas unidades trae;
- cantidad mínima (para escalas por volumen);
- precio de la presentación, moneda (PEN o USD), con o sin IGV;
- vigente desde, y de qué importación vino.

Un precio nuevo **agrega** una fila; el anterior queda como historial.

**Uso**

1. **Consulta:** buscar «couché» y ver proveedores y precios lado a lado.
2. **Orden de compra:** con proveedor y producto elegidos, se llenan unidad y costo, editables.
3. **Cotizar:** una tarifa del Taller se enlaza a un producto. Al cambiar el precio, se avisa y se confirma antes de actualizar la tarifa.

## Importar el Excel de un proveedor

1. Elegir proveedor y archivo.
2. Indicar qué columna es qué; se recuerda por proveedor.
3. Vista previa: qué se crea, qué cambia de precio, qué no se entiende y qué ya no viene.
4. Aplicar. Lo que no viene **no se borra**.

La clave para no duplicar: proveedor + código del proveedor (si no trae, descripción normalizada) + presentación + cantidad mínima.

Leer `.xlsx` en el ERP pide una librería nueva, que necesita permiso (regla 15). Para la primera lista se puede convertir a CSV y cargar con un script que muestre el plan antes de aplicar.

## Fases

| Fase | Qué | Hecho cuando |
|---|---|---|
| 0 (sin código) | Anotar lo que más se usa en Cotizador → Taller | Se puede cotizar por partes con costos reales |
| 1 | Tabla, herramientas y pantalla de precios por proveedor | Dos proveedores con precio para el mismo papel, con historial |
| 2 | Importación de listas | La lista de la papelera cargada y vuelta a cargar sin duplicados |
| 3 | Enlace con órdenes de compra y con el Taller | Una orden sale con su costo y una tarifa se actualiza con confirmación |

## Fase 1: lo construido (2026-12-14)

- **Dónde se usa:** Productos → «Precios de proveedores» (`/productos/precios`) y el bloque del mismo nombre en la ficha de cada producto o servicio. Desde la hoja «Anotar precio» se puede crear ahí mismo el producto y el proveedor.
- **Datos:** `core.precios_proveedor`, migración `0050`. Solo se agrega: un precio nuevo deja el anterior como historial; corregir el del mismo día anula el anterior; «anular» no borra. Al fusionar contactos duplicados, sus precios pasan al que queda.
- **Herramientas:** `precios_proveedor_listar`, `precio_proveedor_anotar`, `precio_proveedor_anular` (las dos últimas, en la lista `DINERO` del asistente).
- **Comparación:** el precio por unidad se calcula con lo que trae la presentación (resma de 500 → por pliego). Soles y dólares, y con y sin IGV, se muestran tal cual: **no se convierten**.
- **Falta:** la columna «de qué importación vino» (fase 2), y que el asistente sepa abrir la pantalla (`core/agente/pantallas-del-erp.ts`).

## Por decidir

1. Columnas reales de la lista de la papelera: unidad, moneda, IGV.
2. Cómo cobran la impresión y el plastificado (millar, color, cara, m², mínimo).
3. Si el costo para cotizar va con o sin IGV, y con qué tipo de cambio se pasan los dólares.
4. Si el gramaje va como campo propio en la ficha del producto (hoy no existe).

## Datos que no conviene dar por buenos

Las tarifas de ejemplo del Taller (couché 150 g a S/ 0.45, couché 300 g a S/ 0.90, plancha a S/ 5.00…) son **ilustrativas**. El respaldo de Cotizín del 2026-11-27 (`atlantis-datos/cotizin-empresa01/`, antes de corregir) tiene además tres autoadhesivos entre S/ 220 y S/ 258 «por pliego», que parecen precios de paquete. No se comprobó qué hay hoy en el ERP en línea.

## Referencias

Otros proyectos propios: no se vio en los revisados nada de precios de varios proveedores ni importación de sus listas. De Cotizín sirven la copia del costo al cotizar y el cambio de precios en bloque (ya portados en parte).

Mercado (leído el 2026-12-14; solo como ideas, ver regla 12):

- Varias ofertas de proveedor por artículo: [Odoo 18](https://raw.githubusercontent.com/odoo/odoo/18.0/addons/product/models/product_supplierinfo.py), [ERPNext](https://docs.frappe.io/erpnext/item-price), [Dolibarr](https://raw.githubusercontent.com/Dolibarr/dolibarr/develop/htdocs/install/mysql/tables/llx_product_fournisseur_price.sql).
- Precio como lo publica el proveedor, con escalas y conversión de kg a pliegos: [Keyline, MIS de imprenta](https://intercom.help/keyline/en/articles/18315516).
- Importación que combina o reemplaza, con revisión previa: [Keyline](https://intercom.help/keyline/en/articles/2753460-import-export-function-and-managing-materials-and-papers).

No se encontró una lista vigente de una papelera peruana que indique moneda e IGV.
