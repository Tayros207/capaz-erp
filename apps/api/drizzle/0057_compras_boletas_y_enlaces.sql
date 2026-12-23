ALTER TABLE "core"."cliente_comercial" ADD COLUMN "es_nuevo_rus" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD COLUMN "con_ruc_del_comprador" boolean;--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD COLUMN "primero_id" uuid;--> statement-breakpoint
ALTER TABLE "compras"."facturas" ADD COLUMN "tipo" text DEFAULT '01' NOT NULL;--> statement-breakpoint
ALTER TABLE "compras"."facturas" ADD COLUMN "con_ruc_del_comprador" boolean;--> statement-breakpoint
ALTER TABLE "registro"."comprobantes" ADD CONSTRAINT "comprobantes_primero_fk" FOREIGN KEY ("tenant_id","primero_id") REFERENCES "registro"."comprobantes"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compras"."facturas" ADD CONSTRAINT "factura_tipo" CHECK ("compras"."facturas"."tipo" in ('01', '03', '12', '14', '00'));
