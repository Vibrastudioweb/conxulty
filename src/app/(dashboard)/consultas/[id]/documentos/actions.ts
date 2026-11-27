"use server";

import { redirect } from "next/navigation";
import { requireMedicoSesion, requirePro } from "@/modules/core/autorizacion";
import { obtenerConsulta, EstadoConsultaInvalidoError } from "@/modules/core/consultas";
import { emitirDocumento, rutaDocumento } from "@/modules/documentos/documentos";
import { leerRecetaDeFormulario } from "@/modules/documentos/formularioReceta";

export async function emitirRecetaAction(formData: FormData) {
  const { session, medico } = await requireMedicoSesion();
  await requirePro("documentos");

  const consultaId = String(formData.get("consultaId") ?? "");
  if (!consultaId) {
    throw new Error("Falta la consulta.");
  }

  // Mismo patrón que guardarConsultaAction/cerrarConsultaAction: el
  // organizacionId siempre viene de la sesión, y solo el médico dueño de la
  // consulta puede escribir sobre ella — nunca se confía en un medicoId
  // enviado por el cliente.
  const consulta = await obtenerConsulta({
    organizacionId: session.user.organizacionId,
    consultaId,
  });

  if (!consulta || consulta.medicoId !== medico.id) {
    redirect("/hoy");
  }

  const contenido = leerRecetaDeFormulario(formData);
  if (!contenido) {
    redirect(`/consultas/${consultaId}/documentos/nueva?error=1`);
  }

  let documentoId: string;
  try {
    ({ documentoId } = await emitirDocumento({
      organizacionId: session.user.organizacionId,
      actorId: session.user.id,
      medicoId: medico.id,
      consultaId,
      tipo: "RECETA",
      contenido,
    }));
  } catch (err) {
    if (err instanceof EstadoConsultaInvalidoError) {
      redirect(`/consultas/${consultaId}?error=1`);
    }
    throw err;
  }

  redirect(rutaDocumento(documentoId));
}
