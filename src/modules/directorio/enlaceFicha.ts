import { prisma } from "@/db/client";
import { vencimientoParaDirectorio } from "@/modules/suscripcion/vencimientoDirectorio";

/** Dónde vive el Directorio público. Variable por si algún día cambia de
 *  dominio; hoy es siempre conxulty.com. */
export const URL_DIRECTORIO = (process.env.DIRECTORIO_PUBLICO_URL ?? "https://conxulty.com").replace(/\/+$/, "");

/**
 * El enlace que va en el QR del récipe ("Agenda tu control"), o null si
 * no hay que imprimirlo.
 *
 * Solo si la ficha está publicada y no vencida (fin de período + días de
 * gracia, la misma fecha que apaga teléfono y agenda en el Directorio). Un
 * QR que lleva a una ficha sin agenda le promete al paciente algo que no
 * hay. `undefined` (cuenta sin suscripción del OS) cuenta como vigente: el
 * Directorio maneja esa ficha por su cuenta.
 *
 * `?origen=recipe` es para poder medir cuántos pacientes llegan por el
 * papel — es la apuesta de distribución del récipe.
 */
export async function enlaceFichaParaRecipe(organizacionId: string): Promise<string | null> {
  const organizacion = await prisma.organizacion.findUnique({
    where: { id: organizacionId },
    select: { fichaDirectorioSincronizada: true, fichaDirectorioSlug: true },
  });
  if (!organizacion?.fichaDirectorioSincronizada || !organizacion.fichaDirectorioSlug) {
    return null;
  }

  const vence = await vencimientoParaDirectorio(organizacionId);
  if (vence instanceof Date && vence.getTime() < Date.now()) {
    return null;
  }

  return `${URL_DIRECTORIO}/medico/${encodeURIComponent(organizacion.fichaDirectorioSlug)}?origen=recipe`;
}
