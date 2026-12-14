-- ===== Detalle del trabajo en la constancia =====
-- Foto de las líneas del pedido u orden al emitirla. Las ya emitidas quedan en null: un documento entregado no se
-- reescribe. Sin permisos nuevos: la tabla ya da select e insert, y la columna no se puede cambiar.
ALTER TABLE "registro"."constancias" ADD COLUMN "trabajo" jsonb;--> statement-breakpoint
ALTER TABLE "registro"."constancias" ADD CONSTRAINT "constancia_trabajo" CHECK ("registro"."constancias"."trabajo" is null or jsonb_typeof("registro"."constancias"."trabajo") = 'object');