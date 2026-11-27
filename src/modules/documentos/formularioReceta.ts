import { z } from "zod";
import type { ContenidoReceta } from "./documentos";

/**
 * Cómo se lee un récipe del formulario. Compartido por el récipe de una
 * consulta y por el récipe suelto (sin consulta, desde Hoy o la ficha del
 * paciente): son el mismo papel y tienen que validarse exactamente igual.
 */
export const NUMERO_LINEAS_MEDICAMENTO = 4;

const medicamentoSchema = z.object({
  nombre: z.string().trim().min(1).max(200),
  indicaciones: z.string().trim().min(1).max(500),
});

const recetaSchema = z.object({
  medicamentos: z.array(medicamentoSchema).min(1, "Agrega al menos un medicamento."),
  indicacionesGenerales: z.string().trim().max(2000).nullable(),
});

/** Devuelve el contenido validado, o null si el récipe no se puede emitir. */
export function leerRecetaDeFormulario(formData: FormData): ContenidoReceta | null {
  const medicamentos: { nombre: string; indicaciones: string }[] = [];
  for (let i = 1; i <= NUMERO_LINEAS_MEDICAMENTO; i++) {
    const nombre = String(formData.get(`medicamentoNombre${i}`) ?? "").trim();
    const indicaciones = String(formData.get(`medicamentoIndicaciones${i}`) ?? "").trim();
    if (nombre || indicaciones) {
      medicamentos.push({ nombre, indicaciones });
    }
  }
  const indicacionesGenerales = String(formData.get("indicacionesGenerales") ?? "").trim();

  const parseo = recetaSchema.safeParse({
    medicamentos,
    indicacionesGenerales: indicacionesGenerales || null,
  });
  return parseo.success ? parseo.data : null;
}
