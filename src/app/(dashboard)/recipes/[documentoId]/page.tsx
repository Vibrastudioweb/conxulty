import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMedico } from "@/modules/core/autorizacion";
import { planDeOrganizacion, planIncluyeModulo } from "@/modules/suscripcion/plan";
import { PanelSoloPro } from "@/components/suscripcion/PanelSoloPro";
import {
  obtenerDocumento,
  type ContenidoReceta,
} from "@/modules/documentos/documentos";
import { ETIQUETAS_TIPO_DOCUMENTO } from "@/components/documentos/tipoDocumento";
import { PrintButton } from "@/components/documentos/PrintButton";
import { RecetaImprimible } from "@/components/documentos/RecetaImprimible";
import QRCode from "qrcode";
import { enlaceFichaParaRecipe } from "@/modules/directorio/enlaceFicha";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { anularDocumentoAction, completarDatosRecipeAction } from "../actions";
import { camposFaltantesRecipe, ETIQUETAS_CAMPO_RECIPE } from "@/modules/documentos/datosDelMedico";

export default async function RecipePage({
  params,
  searchParams,
}: {
  params: Promise<{ documentoId: string }>;
  searchParams: Promise<{ anulado?: string; error?: string; datos?: string }>;
}) {
  // Lectura: cualquier médico de la organización puede ver un documento
  // emitido, aunque no sea quien lo emitió (mismo criterio que Historia
  // Clínica — Bloque D). No hace falta resolverMedicoAutenticado aquí
  // porque no hay ninguna verificación de ownership en la lectura.
  const session = await requireMedico();
  if (!planIncluyeModulo(await planDeOrganizacion(session.user.organizacionId), "documentos")) {
    return <PanelSoloPro modulo="documentos" />;
  }
  const { documentoId } = await params;
  const { anulado, error, datos } = await searchParams;

  const documento = await obtenerDocumento({
    organizacionId: session.user.organizacionId,
    documentoId,
  });

  if (!documento) {
    notFound();
  }

  const contenido = documento.contenido as unknown as ContenidoReceta;

  // Lo que le falta al papel (MPPS, colegio, cédula). Solo se le ofrece
  // completarlo al médico que lo emitió —son SUS datos— y no en un récipe
  // anulado, que no se va a usar.
  const faltan =
    documento.medico.usuarioId === session.user.id && !documento.anuladoEn
      ? camposFaltantesRecipe(documento.medico)
      : [];

  // QR "Agenda tu control": solo con ficha publicada y vigente. Un récipe
  // anulado no lo lleva — no tiene por qué invitar a nada.
  const enlaceFicha = documento.anuladoEn
    ? null
    : await enlaceFichaParaRecipe(session.user.organizacionId);
  const qrSvg = enlaceFicha
    ? await QRCode.toString(enlaceFicha, { type: "svg", margin: 0, errorCorrectionLevel: "M" })
    : null;
  const estaAnulada = documento.anuladoEn !== null;

  const sede = documento.medico.sedes[0];

  return (
    <>
    {/* Lo que va al papel: hoja carta horizontal con récipe e indicaciones
        (ver RecetaImprimible). Todo el <main> de abajo es solo pantalla. */}
    <RecetaImprimible
      datos={{
        fechaEmision: documento.fechaEmision,
        contenido,
        anulada: documento.anuladoEn
          ? { fecha: documento.anuladoEn, motivo: documento.motivoAnulacion }
          : null,
        paciente: documento.paciente,
        medico: {
          nombre: documento.medico.usuario.nombre,
          especialidad: documento.medico.especialidad,
          numeroColegiado: documento.medico.numeroColegiado,
          numeroMpps: documento.medico.numeroMpps,
          cedula: documento.medico.cedula,
          telefono: documento.medico.telefonoPublico,
        },
        consultorio: {
          nombre: documento.organizacion.nombre,
          direccion: sede ? `${sede.direccion}, ${sede.municipio}` : null,
          municipio: sede?.municipio ?? null,
        },
        qrSvg,
      }}
    />
    <main className="mx-auto min-h-screen max-w-md bg-background px-4 py-6 print:hidden">
      {/* 13-nov-2026 (auditoría del núcleo clínico): una receta anulada
          sigue existiendo —no se borra, para no dejar la historia clínica
          mintiendo— así que lo que no puede pasar es que se vea igual que
          una válida. El sello NO lleva `print:hidden`: si alguien imprime
          una receta anulada, el papel tiene que decirlo. */}
      {estaAnulada && (
        <div className="mb-4 rounded-card border-2 border-amber-500 bg-amber-50 px-4 py-3">
          <p className="text-section-title font-semibold uppercase tracking-wide text-amber-900">Anulado</p>
          <p className="mt-1 text-body-secondary text-amber-900">
            El{" "}
            {documento.anuladoEn?.toLocaleDateString("es", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
            {documento.motivoAnulacion ? ` · ${documento.motivoAnulacion}` : ""}
          </p>
          <p className="mt-1 text-body-secondary text-amber-900">
            Este récipe no tiene validez. Se conserva como parte de la historia clínica.
          </p>
        </div>
      )}

      {anulado && !estaAnulada && (
        <div className="mb-4 print:hidden">
          <Alert tone="success">Récipe anulado.</Alert>
        </div>
      )}
      {error === "sin_motivo" && (
        <div className="mb-4 print:hidden">
          <Alert tone="danger">Escribe por qué se anula. Sin motivo no se anula.</Alert>
        </div>
      )}
      {error === "ya_anulado" && (
        <div className="mb-4 print:hidden">
          <Alert tone="danger">Este récipe ya estaba anulado.</Alert>
        </div>
      )}

      <div className="print:hidden">
        {/* Un récipe puede venir de una consulta o ser suelto (emitido
            desde Hoy o la ficha, sin consulta). Se vuelve a donde nació. */}
        {documento.consulta ? (
          <Link
            href={`/consultas/${documento.consulta.id}`}
            className="text-sm text-brand-primary hover:underline"
          >
            ← Volver a la consulta
          </Link>
        ) : (
          <Link
            href={`/pacientes/${documento.paciente.id}`}
            className="text-sm text-brand-primary hover:underline"
          >
            ← Ver ficha de {documento.paciente.nombre}
          </Link>
        )}
      </div>

      <div className="mt-4 rounded-card border border-border bg-surface p-6 print:mt-0 print:rounded-none print:border-none print:p-0">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-lg font-semibold text-text-primary">
            {ETIQUETAS_TIPO_DOCUMENTO[documento.tipo] ?? documento.tipo}
          </h1>
          <span className="text-xs text-text-secondary">
            {documento.fechaEmision.toLocaleDateString("es", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}
          </span>
        </div>

        <dl className="mt-4 space-y-1 text-sm text-text-secondary">
          <div>
            <span className="font-medium text-text-primary">Paciente:</span>{" "}
            {documento.paciente.nombre} {documento.paciente.apellido}
          </div>
          <div>
            <span className="font-medium text-text-primary">Médico:</span>{" "}
            {documento.medico.usuario.nombre}
            {documento.medico.especialidad
              ? ` · ${documento.medico.especialidad}`
              : ""}
            {documento.medico.numeroColegiado
              ? ` · Col. ${documento.medico.numeroColegiado}`
              : ""}
          </div>
        </dl>

        <div className="mt-6 space-y-3">
          {contenido.medicamentos.map((medicamento, i) => (
            <div
              key={i}
              className="border-b border-border pb-2 last:border-none"
            >
              <p className="text-sm font-medium text-text-primary">
                {medicamento.nombre}
              </p>
              <p className="text-sm text-text-secondary">
                {medicamento.indicaciones}
              </p>
            </div>
          ))}
        </div>

        {contenido.indicacionesGenerales && (
          <p className="mt-4 text-sm text-text-secondary">
            {contenido.indicacionesGenerales}
          </p>
        )}
      </div>

      {datos && faltan.length === 0 && (
        <div className="mt-4 print:hidden">
          <Alert tone="success">Listo, tu récipe ya sale con tus datos completos.</Alert>
        </div>
      )}

      {/* 27-nov-2026: antes, si al médico le faltaba el MPPS, la línea
          simplemente no salía y se enteraba en la farmacia. Ahora se le
          dice antes de imprimir y lo completa acá mismo. */}
      {faltan.length > 0 && (
        <form
          action={completarDatosRecipeAction}
          className="mt-4 rounded-card border-2 border-amber-400 bg-amber-50 p-4 print:hidden"
        >
          <input type="hidden" name="documentoId" value={documento.id} />
          <p className="text-body font-semibold text-amber-950">
            A tu récipe le falta: {faltan.map((c) => ETIQUETAS_CAMPO_RECIPE[c].etiqueta).join(", ")}
          </p>
          <p className="mt-1 text-body-secondary text-amber-950">
            Sin esto, en la farmacia te lo pueden rechazar. Complétalo aquí y sale en este y en
            todos tus récipes.
          </p>
          {error === "datos_vacios" && (
            <p className="mt-2 text-body-secondary font-semibold text-red-700">
              Escribe al menos uno de los datos.
            </p>
          )}
          <div className="mt-3 space-y-3">
            {faltan.map((campo) => (
              <label key={campo} className="block">
                <span className="mb-1 block text-sm font-medium text-text-primary">
                  {ETIQUETAS_CAMPO_RECIPE[campo].etiqueta}
                </span>
                <Input
                  name={campo}
                  maxLength={40}
                  placeholder={`Ej. ${ETIQUETAS_CAMPO_RECIPE[campo].ejemplo}`}
                  autoComplete="off"
                />
              </label>
            ))}
          </div>
          <Button type="submit" fullWidth className="mt-3">
            Guardar y actualizar el récipe
          </Button>
        </form>
      )}

      <div className="mt-4 flex flex-col gap-2 print:hidden">
        <PrintButton />
        {/* Con la consulta todavía abierta, lo natural es volver a ella
            (el enlace de arriba). Si no, el médico terminó: a Hoy. */}
        {documento.consulta?.estado !== "EN_CURSO" && (
          <Link
            href="/hoy"
            className="inline-flex min-h-11 items-center justify-center rounded-button border border-border px-4 text-body-secondary font-semibold text-text-primary hover:bg-surface-muted"
          >
            Listo, volver a Hoy
          </Link>
        )}
      </div>

      {!estaAnulada && (
        <details className="mt-6 rounded-input border border-border px-3 py-2 print:hidden">
          <summary className="cursor-pointer text-body-secondary text-text-secondary">
            Anular este récipe
          </summary>
          <form action={anularDocumentoAction} className="mt-3 space-y-2">
            <input type="hidden" name="documentoId" value={documento.id} />
            <p className="text-body-secondary text-text-secondary">
              Para cuando se emitió con un error, por ejemplo el medicamento o la dosis
              equivocada. El récipe queda en la historia marcado como anulado, con el
              motivo — no se borra, y al imprimirlo el papel dice que no vale.
            </p>
            <label className="block">
              <span className="text-body-secondary text-text-secondary">Motivo</span>
              <input
                type="text"
                name="motivoAnulacion"
                required
                maxLength={300}
                placeholder="Dosis equivocada"
                className="mt-1 w-full rounded-input border border-border bg-surface px-3 py-2 text-body text-text-primary"
              />
            </label>
            <Button type="submit" variant="secondary" fullWidth>
              Anular récipe
            </Button>
          </form>
        </details>
      )}
    </main>
    </>
  );
}
