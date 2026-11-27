import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMedicoSesion } from "@/modules/core/autorizacion";
import { planDeOrganizacion, planIncluyeModulo } from "@/modules/suscripcion/plan";
import { PanelSoloPro } from "@/components/suscripcion/PanelSoloPro";
import { obtenerConsulta } from "@/modules/core/consultas";
import { CamposReceta } from "@/components/documentos/CamposReceta";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { emitirRecetaAction } from "../actions";
import { RespaldoFormulario } from "@/components/formularios/RespaldoFormulario";

export default async function NuevaRecetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { session, medico } = await requireMedicoSesion();
  if (!planIncluyeModulo(await planDeOrganizacion(session.user.organizacionId), "documentos")) {
    return <PanelSoloPro modulo="documentos" />;
  }
  const { id } = await params;
  const { error } = await searchParams;

  const consulta = await obtenerConsulta({
    organizacionId: session.user.organizacionId,
    consultaId: id,
  });

  // Solo el médico dueño de la consulta puede emitir, y nunca sobre una
  // consulta ANULADA — mismo criterio que en la página de la consulta.
  if (
    !consulta ||
    consulta.medicoId !== medico.id ||
    consulta.estado === "ANULADA"
  ) {
    notFound();
  }

  return (
    <main className="mx-auto min-h-screen max-w-md bg-background px-4 py-6">
      <Link
        href={`/consultas/${id}`}
        className="text-sm text-brand-primary hover:underline"
      >
        ← Volver a la consulta
      </Link>
      <h1 className="mt-2 font-display text-lg font-semibold text-text-primary">
        Nuevo récipe
      </h1>
      <p className="mt-1 text-sm text-text-secondary">
        {consulta.paciente.nombre} {consulta.paciente.apellido}
      </p>

      {error && (
        <div className="mt-3">
          <Alert tone="danger">
            Revisa el récipe: hace falta al menos un medicamento, y cada uno con sus
            indicaciones.
          </Alert>
        </div>
      )}

      <form action={emitirRecetaAction} className="mt-4 space-y-5">
        {/* Una línea con el medicamento pero sin indicaciones invalida la
            receta entera; sin esto, la página volvía con las cuatro líneas
            vacías. */}
        <RespaldoFormulario clave={`receta:${id}`} restaurar={Boolean(error)} />
        <input type="hidden" name="consultaId" value={id} />

        <CamposReceta />

        <Button type="submit" fullWidth>
          Emitir récipe
        </Button>
      </form>
    </main>
  );
}
