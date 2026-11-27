import { prisma } from "@/db/client";
import type { Prisma, TipoDocumento } from "@prisma/client";
import { registrarEvento } from "@/modules/trazabilidad";
import { validarConsistenciaDocumento } from "@/db/consistenciaOrganizacional";
import {
  ConsultaNoEncontradaError,
  EstadoConsultaInvalidoError,
} from "@/modules/core/consultas";

/**
 * Casos de uso reales de Documento (Bloque E — MVP de recetas). Un documento
 * es inmutable: no existe actualizar/editar aquí, solo emitir, listar,
 * obtener y ANULAR — que no es editar ni borrar: el documento se queda
 * entero, marcado, con fecha y motivo. Toda lectura/escritura va scoped por organizacionId; el médico
 * emisor y el actor de trazabilidad siempre vienen de la sesión — nunca del
 * cliente (ver las Server Actions en
 * app/(dashboard)/consultas/[id]/documentos).
 */

export interface MedicamentoRecetado {
  nombre: string;
  indicaciones: string;
}

/** Forma de `contenido` cuando tipo = RECETA. */
export interface ContenidoReceta {
  medicamentos: MedicamentoRecetado[];
  indicacionesGenerales: string | null;
}

/**
 * Un documento solo puede emitirse sobre una consulta activa (EN_CURSO o
 * CERRADA) — nunca sobre una ANULADA. A diferencia de guardar/cerrar
 * consulta, aquí sí se permite EN_CURSO además de CERRADA: una receta puede
 * necesitarse durante la atención, no solo al cierre.
 */
export class PacienteParaRecetaInvalidoError extends Error {
  constructor(mensaje = "El paciente no existe, está archivado o no pertenece a esta organización.") {
    super(mensaje);
    this.name = "PacienteParaRecetaInvalidoError";
  }
}

/**
 * Emite un documento. Con `consultaId`, sobre esa consulta (el paciente
 * sale de ella). Sin consulta, con `pacienteId`: un récipe suelto
 * (27-nov-2026, generador de récipes de Hoy) — el control mensual de un
 * crónico, un familiar que viene por el tratamiento — sin inventar una
 * consulta que no ocurrió.
 */
export async function emitirDocumento(input: {
  organizacionId: string;
  actorId: string;
  medicoId: string;
  consultaId?: string | null;
  pacienteId?: string | null;
  tipo: TipoDocumento;
  contenido: ContenidoReceta;
}): Promise<{ documentoId: string }> {
  let pacienteId: string;

  if (input.consultaId) {
    const consulta = await prisma.consulta.findFirst({
      where: { id: input.consultaId, organizacionId: input.organizacionId },
      select: { pacienteId: true, estado: true },
    });

    if (!consulta) {
      throw new ConsultaNoEncontradaError();
    }

    if (consulta.estado === "ANULADA") {
      throw new EstadoConsultaInvalidoError(
        "No se puede emitir un documento sobre una consulta anulada.",
      );
    }

    // Si además vino un paciente, tiene que ser el de la consulta.
    if (input.pacienteId && input.pacienteId !== consulta.pacienteId) {
      throw new PacienteParaRecetaInvalidoError("El paciente no es el de la consulta.");
    }

    await validarConsistenciaDocumento({
      organizacionId: input.organizacionId,
      consultaId: input.consultaId,
      medicoId: input.medicoId,
    });
    pacienteId = consulta.pacienteId;
  } else {
    if (!input.pacienteId) {
      throw new PacienteParaRecetaInvalidoError("Falta el paciente.");
    }
    // findFirst con organización: un id de paciente de otro consultorio no
    // existe para este, ni siquiera para saber que existe.
    const paciente = await prisma.paciente.findFirst({
      where: { id: input.pacienteId, organizacionId: input.organizacionId },
      select: { activo: true },
    });
    if (!paciente || !paciente.activo) {
      throw new PacienteParaRecetaInvalidoError();
    }
    const medico = await prisma.medico.findFirst({
      where: { id: input.medicoId, organizacionId: input.organizacionId },
      select: { id: true },
    });
    if (!medico) {
      throw new PacienteParaRecetaInvalidoError("El médico no pertenece a esta organización.");
    }
    pacienteId = input.pacienteId;
  }

  const documento = await prisma.documento.create({
    data: {
      organizacionId: input.organizacionId,
      pacienteId,
      consultaId: input.consultaId ?? null,
      medicoId: input.medicoId,
      tipo: input.tipo,
      contenido: input.contenido as unknown as Prisma.InputJsonValue,
    },
  });

  await registrarEvento({
    organizacionId: input.organizacionId,
    actorId: input.actorId,
    accion: "emitir_documento",
    entidadTipo: "Documento",
    entidadId: documento.id,
    pacienteId,
    cambios: { tipo: input.tipo, ...(input.consultaId ? {} : { sinConsulta: true }) },
  });

  return { documentoId: documento.id };
}

export class DocumentoNoEncontradoError extends Error {
  constructor() {
    super("El documento no existe o no pertenece a esta organización.");
    this.name = "DocumentoNoEncontradoError";
  }
}

export class MotivoAnulacionRequeridoError extends Error {
  constructor() {
    super("Hay que decir por qué se anula el documento.");
    this.name = "MotivoAnulacionRequeridoError";
  }
}

export class DocumentoYaAnuladoError extends Error {
  constructor() {
    super("Este documento ya está anulado.");
    this.name = "DocumentoYaAnuladoError";
  }
}

/**
 * Anula una receta equivocada (13-nov-2026, auditoría del núcleo clínico).
 *
 * EL HUECO QUE CIERRA: no había forma de invalidar una receta mal emitida
 * —medicamento equivocado, dosis equivocada—. Seguía imprimible y con cara
 * de válida, y si el médico emitía la correcta, la historia quedaba con
 * dos recetas contradictorias sin ninguna señal de cuál vale.
 *
 * NO SE BORRA, SE MARCA. Una receta que desaparece deja la historia
 * clínica mintiendo; una marcada como anulada la deja diciendo la verdad,
 * que es justo lo que hace falta si alguien pregunta después qué se le
 * recetó a este paciente y cuándo.
 *
 * El motivo es obligatorio por lo mismo: "anulada" sin decir por qué no le
 * sirve a nadie que lea esa historia después.
 */
export async function anularDocumento(input: {
  organizacionId: string;
  actorId: string;
  documentoId: string;
  motivo: string;
}): Promise<void> {
  const motivo = input.motivo.trim();
  if (!motivo) {
    throw new MotivoAnulacionRequeridoError();
  }

  const documento = await prisma.documento.findFirst({
    where: { id: input.documentoId, organizacionId: input.organizacionId },
    select: { anuladoEn: true, pacienteId: true },
  });

  if (!documento) {
    throw new DocumentoNoEncontradoError();
  }
  if (documento.anuladoEn) {
    throw new DocumentoYaAnuladoError();
  }

  // updateMany con `anuladoEn: null` en el where: si otra pestaña lo anuló
  // entre la lectura y esta escritura, actualiza 0 filas y no se pisa el
  // motivo que puso la primera.
  const resultado = await prisma.documento.updateMany({
    where: { id: input.documentoId, organizacionId: input.organizacionId, anuladoEn: null },
    data: { anuladoEn: new Date(), motivoAnulacion: motivo },
  });

  if (resultado.count !== 1) {
    throw new DocumentoYaAnuladoError();
  }

  await registrarEvento({
    organizacionId: input.organizacionId,
    actorId: input.actorId,
    accion: "anular_documento",
    entidadTipo: "Documento",
    entidadId: input.documentoId,
    pacienteId: documento.pacienteId,
    cambios: { motivo },
  });
}

/** Resumen de los documentos de una consulta — para la sección Documentos de /consultas/[id]. */
export async function listarDocumentosDeConsulta(input: {
  organizacionId: string;
  consultaId: string;
}) {
  return prisma.documento.findMany({
    where: {
      organizacionId: input.organizacionId,
      consultaId: input.consultaId,
    },
    select: {
      id: true,
      tipo: true,
      fechaEmision: true,
      anuladoEn: true,
      motivoAnulacion: true,
      medico: {
        select: { usuario: { select: { nombre: true } } },
      },
    },
    orderBy: { fechaEmision: "desc" },
  });
}

/**
 * Documentos de TODAS las consultas de un paciente, más recientes primero —
 * para la sección "Documentos" de la ficha del paciente. `documento` no
 * tiene `pacienteId` propio (se deriva de `consulta.pacienteId`, ver
 * comentario del modelo en schema.prisma), así que se filtra por relación
 * anidada en vez de por un campo directo.
 */
export async function listarDocumentosDelPaciente(input: {
  organizacionId: string;
  pacienteId: string;
}) {
  return prisma.documento.findMany({
    where: {
      organizacionId: input.organizacionId,
      // Por el paciente del documento, no por el de la consulta: así entran
      // también los récipes sueltos, que no tienen consulta.
      pacienteId: input.pacienteId,
    },
    select: {
      id: true,
      tipo: true,
      fechaEmision: true,
      anuladoEn: true,
      motivoAnulacion: true,
      consultaId: true,
      medico: {
        select: { usuario: { select: { nombre: true } } },
      },
    },
    orderBy: { fechaEmision: "desc" },
  });
}

/** Documento completo, con lo necesario para la vista de detalle/impresión. */
export async function obtenerDocumento(input: {
  organizacionId: string;
  documentoId: string;
}) {
  return prisma.documento.findFirst({
    where: { id: input.documentoId, organizacionId: input.organizacionId },
    include: {
      // El paciente va directo en el documento: un récipe suelto no tiene
      // consulta de la que sacarlo.
      paciente: {
        select: {
          id: true,
          nombre: true,
          apellido: true,
          documentoIdentidad: true,
          fechaNacimiento: true,
        },
      },
      consulta: { select: { id: true, estado: true } },
      medico: {
        select: {
          especialidad: true,
          numeroColegiado: true,
          // Membrete del formato de impresión (RecetaImprimible).
          id: true,
          usuarioId: true,
          profesion: true,
          numeroMpps: true,
          cedula: true,
          telefonoPublico: true,
          sedes: { select: { direccion: true, municipio: true }, orderBy: { createdAt: "asc" }, take: 1 },
          usuario: { select: { nombre: true } },
        },
      },
      organizacion: { select: { nombre: true } },
    },
  });
}

/** Récipes no anulados de una consulta — para decidir si al cerrarla hay
 *  que preguntar por el récipe. */
export async function contarRecetasVigentes(input: {
  organizacionId: string;
  consultaId: string;
}): Promise<number> {
  return prisma.documento.count({
    where: {
      organizacionId: input.organizacionId,
      consultaId: input.consultaId,
      tipo: "RECETA",
      anuladoEn: null,
    },
  });
}

/** Dónde se ve un documento. Una sola ruta para todos, tengan o no
 *  consulta (la vieja, /consultas/[id]/documentos/[documentoId], redirige
 *  acá para no romper enlaces ya guardados o impresos). */
export function rutaDocumento(documentoId: string): string {
  return `/recipes/${encodeURIComponent(documentoId)}`;
}
