import { Input } from "@/components/ui/Input";
import { Textarea } from "@/components/ui/Textarea";
import { NUMERO_LINEAS_MEDICAMENTO } from "@/modules/documentos/formularioReceta";

/**
 * Los campos del récipe. Mismo formulario para el récipe de una consulta y
 * para el suelto: si se escribieran dos veces, tarde o temprano dirían
 * cosas distintas.
 */
export function CamposReceta() {
  return (
    <>
      {Array.from({ length: NUMERO_LINEAS_MEDICAMENTO }).map((_, i) => (
        <div key={i} className="space-y-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-text-secondary">
            Medicamento {i + 1}
            {i === 0 ? "" : " (opcional)"}
          </h2>
          <Input
            name={`medicamentoNombre${i + 1}`}
            maxLength={200}
            placeholder="Nombre y presentación (ej. Amoxicilina 500mg)"
          />
          <Input
            name={`medicamentoIndicaciones${i + 1}`}
            maxLength={500}
            placeholder="Indicaciones (ej. 1 cápsula cada 8h por 7 días)"
          />
        </div>
      ))}

      <div>
        <label
          htmlFor="indicacionesGenerales"
          className="mb-1 block text-sm font-medium text-text-primary"
        >
          Indicaciones generales (opcional)
        </label>
        <Textarea id="indicacionesGenerales" name="indicacionesGenerales" rows={2} maxLength={2000} />
      </div>
    </>
  );
}
