CREATE TABLE "core"."precios_proveedor" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"tenant_id" text NOT NULL,
	"producto_id" uuid NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"codigo_proveedor" text,
	"descripcion_proveedor" text,
	"presentacion" text NOT NULL,
	"contenido_milesimas" bigint DEFAULT 1000 NOT NULL,
	"cantidad_minima_milesimas" bigint DEFAULT 1000 NOT NULL,
	"precio_milesimas" bigint NOT NULL,
	"moneda" text DEFAULT 'PEN' NOT NULL,
	"incluye_igv" boolean DEFAULT true NOT NULL,
	"vigente_desde" date NOT NULL,
	"nota" text,
	"creado_por" text NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"anulado_en" timestamp with time zone,
	"anulado_por" text,
	CONSTRAINT "precios_proveedor_empresa_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "precio_proveedor_cantidades" CHECK ("core"."precios_proveedor"."contenido_milesimas" > 0 and "core"."precios_proveedor"."cantidad_minima_milesimas" > 0),
	CONSTRAINT "precio_proveedor_precio" CHECK ("core"."precios_proveedor"."precio_milesimas" > 0),
	CONSTRAINT "precio_proveedor_moneda" CHECK ("core"."precios_proveedor"."moneda" IN ('PEN', 'USD', 'EUR')),
	CONSTRAINT "precio_proveedor_anulacion" CHECK (("core"."precios_proveedor"."anulado_en" is null) = ("core"."precios_proveedor"."anulado_por" is null))
);
--> statement-breakpoint
ALTER TABLE "core"."precios_proveedor" ADD CONSTRAINT "precios_proveedor_producto_fk" FOREIGN KEY ("tenant_id","producto_id") REFERENCES "core"."productos"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "core"."precios_proveedor" ADD CONSTRAINT "precios_proveedor_proveedor_fk" FOREIGN KEY ("tenant_id","proveedor_id") REFERENCES "core"."clientes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_precios_proveedor_dia" ON "core"."precios_proveedor" USING btree ("tenant_id","producto_id","proveedor_id","presentacion","contenido_milesimas","cantidad_minima_milesimas","vigente_desde") WHERE "core"."precios_proveedor"."anulado_en" is null;--> statement-breakpoint
CREATE INDEX "idx_precios_proveedor_proveedor" ON "core"."precios_proveedor" USING btree ("tenant_id","proveedor_id");
--> statement-breakpoint
-- ===== Seguridad a mano (drizzle-kit no genera FORCE RLS ni GRANT) =====
select core.aplicar_aislamiento('core.precios_proveedor', 'insercion');
--> statement-breakpoint
-- Un precio no se edita ni se borra. Lo único que cambia es su anulación y, al fusionar dos contactos, a cuál apunta.
grant update (proveedor_id, anulado_en, anulado_por) on core.precios_proveedor to capaz_app;
