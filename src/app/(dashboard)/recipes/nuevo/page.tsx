import Link from "next/link";
import { requireMedicoSesion } from "@/modules/core/autorizacion";
import { planDeOrganizacion, planIncluyeModulo } from "@/modules/suscripcion/plan";
import { PanelSoloPro } from "@/components/suscripcion/PanelSoloPro";
import { buscarPacientes, obtenerPaciente } from "@/modules/core/pacientes";
import { CamposReceta } from "@/components/documentos/CamposReceta";
import { RespaldoFormulario } from "@/components/formularios/RespaldoFormulario";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { crearPacienteAction } from "../../pacientes/actions";
import { emitirRecetaSueltaAction } from "../actions";

/**
 * Generador de récipes (27-nov-2026): un récipe para un paciente, nuevo o
 * existente, sin abrir una consulta. Dos pasos en la misma dirección:
 *
 *   1. ¿Para quién? — buscar al paciente o crearlo con lo mínimo que
 *      lleva el papel (nombre, cédula, fecha de nacimiento para la edad).
 *   2. El récipe — los mismos campos que el de una consulta.
 *
 * El paso lo decide `?pacienteId=`: sin él, se elige paciente.
 */
export default async function GeneradorRecipePage({
  searchParams,
}: {
  searchParams: Promise<{ pacienteId?: string; q?: string; nuevo?: string; error?: string }>;
}) {
  const { session } = await requireMedicoSesion();
  const organizacionId = session.user.organizacionId;
  if (!planIncluyeModulo(await planDeOrganizacion(organizacionId), "documentos")) {
    return <PanelSoloPro modulo="documentos" />;
  }
  const { pacienteId, q, nuevo, error } = await searchParams;

  const paciente = pacienteId ? await obtenerPaciente({ organizacionId, pacienteId }) : null;

  // ── Paso 2: el récipe ──────────────────────────────────────────────
  if (paciente && paciente.activo) {
    return (
      <main className="mx-auto min-h-screen max-w-md bg-background px-4 py-6">
        <Link href="/hoy" className="text-sm text-brand-primary hover:underline">
          ← Volver a Hoy
        </Link>
        <h1 className="mt-2 font-display text-lg font-semibold text-text-primary">Nuevo récipe</h1>
        <div className="mt-1 flex items-baseline justify-between gap-3">
          <p className="text-sm text-text-primary">
            {paciente.nombre} {paciente.apellido}
            {paciente.documentoIdentidad && (
              <span className="text-text-secondary"> · C.I. {paciente.documentoIdentidad}</span>
            )}
          </p>
          <Link href="/recipes/nuevo" className="shrink-0 text-sm text-brand-primary hover:underline">
            Cambiar paciente
          </Link>
        </div>

        {error && (
          <div className="mt-3">
            <Alert tone="danger">
              Revisa el récipe: hace falta al menos un medicamento, y cada uno con sus
              indicaciones.
            </Alert>
          </div>
        )}

        <form action={emitirRecetaSueltaAction} className="mt-4 space-y-5">
          <RespaldoFormulario clave={`receta-suelta:${paciente.id}`} restaurar={Boolean(error)} />
          <input type="hidden" name="pacienteId" value={paciente.id} />
          <CamposReceta />
          <Button type="submit" fullWidth>
            Emitir récipe
          </Button>
        </form>
      </main>
    );
  }

  // ── Paso 1: ¿para quién? ───────────────────────────────────────────
  const texto = (q ?? "").trim().slice(0, 100);
  const resultados = texto
    ? (await buscarPacientes({ organizacionId, texto })).items
    : [];
  const abrirNuevo = nuevo === "1" || (texto !== "" && resultados.length === 0);

  return (
    <main className="mx-auto min-h-screen max-w-md bg-background px-4 py-6">
      <Link href="/hoy" className="text-sm text-brand-primary hover:underline">
        ← Volver a Hoy
      </Link>
      <h1 className="mt-2 font-display text-lg font-semibold text-text-primary">Generar récipe</h1>
      <p className="mt-1 text-sm text-text-secondary">
        Sin abrir consulta. Queda guardado en la ficha del paciente.
      </p>

      {error === "paciente" && (
        <div className="mt-3">
          <Alert tone="danger">Ese paciente no existe o está archivado. Búscalo de nuevo.</Alert>
        </div>
      )}
      {pacienteId && !paciente?.activo && !error && (
        <div className="mt-3">
          <Alert tone="danger">Ese paciente no existe o está archivado. Búscalo de nuevo.</Alert>
        </div>
      )}

      <form method="get" action="/recipes/nuevo" className="mt-5 flex gap-2">
        <label htmlFor="paciente-del-recipe" className="sr-only">
          ¿Para quién es el récipe?
        </label>
        <Input
          id="paciente-del-recipe"
          name="q"
          defaultValue={texto}
          placeholder="Nombre, apellido o cédula"
          autoFocus={!abrirNuevo}
          maxLength={100}
        />
        <Button type="submit" variant="secondary">
          Buscar
        </Button>
      </form>

      {texto && (
        <div className="mt-3">
          {resultados.length === 0 ? (
            <p className="text-sm text-text-secondary">
              Nadie con “{texto}”. Créalo abajo.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-card border border-border bg-surface">
              {resultados.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/recipes/nuevo?pacienteId=${encodeURIComponent(p.id)}`}
                    className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 hover:bg-surface-muted"
                  >
                    <span className="text-sm font-medium text-text-primary">
                      {p.nombre} {p.apellido}
                    </span>
                    {p.documentoIdentidad && (
                      <span className="text-xs text-text-secondary">C.I. {p.documentoIdentidad}</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <details open={abrirNuevo} className="mt-6 rounded-card border border-border bg-surface px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-text-primary">
          Paciente nuevo
        </summary>

        {error && error !== "paciente" && (
          <div className="mt-3">
            <Alert tone="danger">
              {error === "documento_duplicado"
                ? "Ya hay un paciente con esa cédula. Búscalo arriba por la cédula."
                : error === "fecha_invalida"
                  ? "La fecha de nacimiento no es válida."
                  : "Escribe nombre y apellido."}
            </Alert>
          </div>
        )}

        <form action={crearPacienteAction} className="mt-3 space-y-3">
          <input type="hidden" name="destino" value="receta" />
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="nombre" className="mb-1 block text-sm font-medium text-text-primary">
                Nombre
              </label>
              <Input id="nombre" name="nombre" required maxLength={100} />
            </div>
            <div>
              <label htmlFor="apellido" className="mb-1 block text-sm font-medium text-text-primary">
                Apellido
              </label>
              <Input id="apellido" name="apellido" required maxLength={100} />
            </div>
          </div>
          <div>
            <label
              htmlFor="documentoIdentidad"
              className="mb-1 block text-sm font-medium text-text-primary"
            >
              Cédula (opcional)
            </label>
            <Input id="documentoIdentidad" name="documentoIdentidad" maxLength={20} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="fechaNacimiento"
                className="mb-1 block text-sm font-medium text-text-primary"
              >
                Nacimiento (opcional)
              </label>
              <Input id="fechaNacimiento" name="fechaNacimiento" type="date" />
            </div>
            <div>
              <label htmlFor="telefono" className="mb-1 block text-sm font-medium text-text-primary">
                Teléfono (opcional)
              </label>
              <Input id="telefono" name="telefono" type="tel" maxLength={20} />
            </div>
          </div>
          <p className="text-xs text-text-secondary">
            La cédula y la edad salen impresas en el récipe. El resto de la ficha lo completas
            después.
          </p>
          <Button type="submit" fullWidth>
            Crear y seguir al récipe
          </Button>
        </form>
      </details>
    </main>
  );
}
