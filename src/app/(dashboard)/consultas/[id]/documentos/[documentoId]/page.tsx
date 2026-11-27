import { redirect } from "next/navigation";
import { rutaDocumento } from "@/modules/documentos/documentos";

/**
 * Dirección vieja de un récipe. Desde el 27-nov-2026 todo récipe —tenga o
 * no consulta— vive en /recipes/[id]; esta queda para que no se rompa
 * ningún enlace ya guardado o compartido.
 */
export default async function DocumentoRedireccion({
  params,
}: {
  params: Promise<{ id: string; documentoId: string }>;
}) {
  const { documentoId } = await params;
  redirect(rutaDocumento(documentoId));
}
