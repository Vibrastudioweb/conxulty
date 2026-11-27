"use server";

import { redirect } from "next/navigation";
import { requireMedicoSesion, requirePro } from "@/modules/core/autorizacion";
import {
  anularDocumento,
  emitirDocumento,
  rutaDocumento,
  DocumentoNoEncontradoError,
  DocumentoYaAnuladoError,
  PacienteParaRecetaInvalidoError,
} from "@/modules/documentos/documentos";
import { leerRecetaDeFormulario } from "@/modules/documentos/formularioReceta";
import { completarDatosRecipe, type CampoRecipe } from "@/modules/documentos/datosDelMedico";

/**
 * Récipe suelto: para un paciente, sin consulta. Es el caso del paciente
 * que solo viene a buscar la receta del tratamiento de siempre, o la que
 * se pide por WhatsApp. Antes la única forma era abrir una consulta vacía,
 * y esas consultas fantasma inflaban "consultas del mes" en los reportes.
 *
 * El pacienteId viene del formulario, pero `emitirDocumento` comprueba que
 * sea un paciente activo de ESTA organización; el médico sale de la sesión.
 */
export async function emitirRecetaSueltaAction(formData: FormData) {
  const { session, medico } = await requireMedicoSesion();
  await requirePro("documentos");

  const pacienteId = String(formData.get("pacienteId") ?? "");
  if (!pacienteId) {
    redirect("/recipes/nuevo");
  }
  const volver = `/recipes/nuevo?pacienteId=${encodeURIComponent(pacienteId)}`;

  const contenido = leerRecetaDeFormulario(formData);
  if (!contenido) {
    redirect(`${volver}&error=1`);
  }

  let documentoId: string;
  try {
    ({ documentoId } = await emitirDocumento({
      organizacionId: session.user.organizacionId,
      actorId: session.user.id,
      medicoId: medico.id,
      pacienteId,
      tipo: "RECETA",
      contenido,
    }));
  } catch (err) {
    if (err instanceof PacienteParaRecetaInvalidoError) {
      redirect("/recipes/nuevo?error=paciente");
    }
    throw err;
  }

  redirect(rutaDocumento(documentoId));
}

/**
 * Anula un récipe equivocado (ver `anularDocumento`). No lo borra: el
 * documento se queda entero, marcado, con fecha y motivo.
 *
 * El motivo es obligatorio y viene del formulario; todo lo demás —quién
 * anula, de qué organización— sale de la sesión, nunca del cliente.
 */
export async function anularDocumentoAction(formData: FormData) {
  const { session } = await requireMedicoSesion();
  await requirePro("documentos");

  const documentoId = String(formData.get("documentoId") ?? "");
  if (!documentoId) {
    throw new Error("Falta el documento.");
  }
  const destino = rutaDocumento(documentoId);

  // Tope en el servidor: el maxLength del formulario no protege de una
  // petición armada a mano.
  const motivo = String(formData.get("motivoAnulacion") ?? "").trim().slice(0, 300);
  if (!motivo) {
    redirect(`${destino}?error=sin_motivo`);
  }

  try {
    await anularDocumento({
      organizacionId: session.user.organizacionId,
      actorId: session.user.id,
      documentoId,
      motivo,
    });
  } catch (err) {
    if (err instanceof DocumentoYaAnuladoError) {
      redirect(`${destino}?error=ya_anulado`);
    }
    if (err instanceof DocumentoNoEncontradoError) {
      redirect("/hoy");
    }
    throw err;
  }

  redirect(`${destino}?anulado=1`);
}

/**
 * Completa, desde la pantalla del récipe, los datos del médico que le
 * faltan al papel (MPPS, colegio, cédula) — sin mandarlo a Mi ficha
 * pública. El médico sale de la sesión; el documento solo dice a dónde
 * volver.
 */
export async function completarDatosRecipeAction(formData: FormData) {
  const { session, medico } = await requireMedicoSesion();

  const documentoId = String(formData.get("documentoId") ?? "");
  const destino = documentoId ? rutaDocumento(documentoId) : "/hoy";

  const leer = (campo: CampoRecipe) => {
    const valor = formData.get(campo);
    return valor === null ? undefined : String(valor);
  };
  const guardados = await completarDatosRecipe({
    organizacionId: session.user.organizacionId,
    actorId: session.user.id,
    medicoId: medico.id,
    valores: {
      numeroMpps: leer("numeroMpps"),
      numeroColegiado: leer("numeroColegiado"),
      cedula: leer("cedula"),
    },
  });

  redirect(`${destino}?${guardados.length > 0 ? "datos=1" : "error=datos_vacios"}`);
}
