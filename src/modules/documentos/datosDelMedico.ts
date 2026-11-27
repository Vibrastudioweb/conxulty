import { prisma } from "@/db/client";
import { registrarEvento } from "@/modules/trazabilidad";

/**
 * Los datos del médico que el récipe necesita y que pueden faltar
 * (27-nov-2026, pedido del founder: "un aviso con un formulario de lo que
 * falte para que el médico no tenga que irse a configuraciones").
 *
 * Un récipe sin MPPS o sin número de colegio se lo pueden rechazar en la
 * farmacia, y nada le avisaba al médico: la línea simplemente no salía.
 *
 * Solo lo que se puede llenar en un campo de texto. La dirección no se
 * pide acá: es una sede (municipio, horario) y la crea el registro; un
 * médico sin sede atiende a domicilio u online, y para él un récipe sin
 * dirección es lo correcto.
 *
 * El MPPS solo para profesión MÉDICO (mismo criterio que Mi ficha
 * pública): un odontólogo o psicólogo no tiene MPPS de médico.
 */
export type CampoRecipe = "numeroMpps" | "numeroColegiado" | "cedula";

export const ETIQUETAS_CAMPO_RECIPE: Record<CampoRecipe, { etiqueta: string; ejemplo: string }> = {
  numeroMpps: { etiqueta: "MPPS", ejemplo: "123456" },
  numeroColegiado: { etiqueta: "N.º de colegio (C.M.)", ejemplo: "7890" },
  cedula: { etiqueta: "Tu cédula", ejemplo: "V-15.555.555" },
};

export function camposFaltantesRecipe(medico: {
  profesion: string;
  numeroMpps: string | null;
  numeroColegiado: string | null;
  cedula: string | null;
}): CampoRecipe[] {
  const faltan: CampoRecipe[] = [];
  if (medico.profesion === "MEDICO" && !medico.numeroMpps?.trim()) faltan.push("numeroMpps");
  if (!medico.numeroColegiado?.trim()) faltan.push("numeroColegiado");
  if (!medico.cedula?.trim()) faltan.push("cedula");
  return faltan;
}

/**
 * Guarda SOLO los campos que hoy están vacíos. Este formulario es para
 * completar, no para editar: un valor que ya existe se cambia en Mi ficha
 * pública. Así una petición armada a mano no pisa un MPPS bien cargado.
 *
 * No se avisa al Directorio: no muestra MPPS ni C.M. en ninguna página
 * pública, y la cédula del médico no viaja allá. La próxima vez que el
 * médico guarde Mi ficha pública se mandan con todo lo demás (ese
 * formulario se llena con lo que hay en `Medico`).
 */
export async function completarDatosRecipe(input: {
  organizacionId: string;
  actorId: string;
  medicoId: string;
  valores: Partial<Record<CampoRecipe, string>>;
}): Promise<CampoRecipe[]> {
  const medico = await prisma.medico.findFirst({
    where: { id: input.medicoId, organizacionId: input.organizacionId },
    select: { profesion: true, numeroMpps: true, numeroColegiado: true, cedula: true },
  });
  if (!medico) return [];

  const faltan = camposFaltantesRecipe(medico);
  const datos: Partial<Record<CampoRecipe, string>> = {};
  for (const campo of faltan) {
    const valor = input.valores[campo]?.trim().slice(0, 40);
    if (valor) datos[campo] = valor;
  }
  const guardados = Object.keys(datos) as CampoRecipe[];
  if (guardados.length === 0) return [];

  await prisma.medico.update({ where: { id: input.medicoId }, data: datos });
  await registrarEvento({
    organizacionId: input.organizacionId,
    actorId: input.actorId,
    accion: "completar_datos_recipe",
    entidadTipo: "Medico",
    entidadId: input.medicoId,
    // Solo los nombres de los campos, nunca el valor (mismo criterio que
    // el resto de la trazabilidad).
    cambios: { campos: guardados },
  });
  return guardados;
}
