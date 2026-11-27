-- Récipes sin consulta (27-nov-2026, pedido del founder: "un botón
-- generador de récipes que me permita generar récipe a un paciente nuevo y
-- existente sin necesidad de consulta").
--
-- Hasta hoy todo documento colgaba de una consulta, y de ella se deducía
-- el paciente. Para un récipe suelto —el control mensual de un crónico, un
-- familiar que viene a buscar el tratamiento— obligar a abrir una consulta
-- era inventar una atención que no ocurrió, y además contarla en los
-- reportes. Ahora el paciente va en el documento y la consulta es
-- opcional.
--
-- Idempotente, como el resto.

ALTER TABLE "documentos" ADD COLUMN IF NOT EXISTS "pacienteId" TEXT;

-- Los récipes que ya existen: su paciente es el de su consulta.
UPDATE "documentos" d
SET "pacienteId" = c."pacienteId"
FROM "consultas" c
WHERE d."consultaId" = c."id" AND d."pacienteId" IS NULL;

ALTER TABLE "documentos" ALTER COLUMN "pacienteId" SET NOT NULL;
ALTER TABLE "documentos" ALTER COLUMN "consultaId" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "documentos_organizacionId_pacienteId_fechaEmision_idx"
  ON "documentos"("organizacionId", "pacienteId", "fechaEmision");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'documentos_pacienteId_fkey') THEN
    ALTER TABLE "documentos" ADD CONSTRAINT "documentos_pacienteId_fkey"
      FOREIGN KEY ("pacienteId") REFERENCES "pacientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
