import localFont from "next/font/local";
import type { ContenidoReceta } from "@/modules/documentos/documentos";
import { IsotipoOficial } from "@/components/brand/IsotipoOficial";
import { paginarReceta, type HojaReceta } from "@/modules/documentos/paginarReceta";

/**
 * El récipe en papel.
 *
 * FORMATO (16-nov-2026): hoja carta horizontal partida en dos mitades de
 * media carta, que es como se entrega un récipe en Venezuela:
 *   · izquierda — RÉCIPE: solo los medicamentos, para la farmacia.
 *   · derecha — INDICACIONES: cómo tomar cada uno, para el paciente.
 * Las dos llevan membrete, paciente, fecha y espacio para firma y sello,
 * porque se cortan por la línea punteada y viajan por separado.
 *
 * DISEÑO (27-nov-2026, opción "B con la letra de C" elegida por el
 * founder entre tres maquetas):
 *   · El medicamento manda: letra grande, para que el farmacéutico y el
 *     paciente mayor lo lean sin dudar.
 *   · Recuadro de paciente con C.I. y edad; si falta un dato queda la raya
 *     para escribirlo a mano en vez de un hueco.
 *   · Espacio real para el sello (~1 pulgada) — antes había una raya y
 *     nada encima.
 *   · QR "Agenda tu control" a la ficha del Directorio, solo si está
 *     publicada y vigente (ver `enlaceFichaParaRecipe`).
 *   · Isotipo oficial + "conxulty.com" pequeño al pie, siempre.
 *   · Un solo color (índigo de marca) que en una impresora en blanco y
 *     negro sale gris y no se pierde nada.
 *
 * Solo existe en papel (`rx-hojas` se oculta en pantalla). Si no cabe en
 * una hoja, sigue en otra (ver paginarReceta). CSS propio con
 * medidas en pulgadas porque aquí el tamaño físico es el requisito, y
 * `@page` no se puede expresar con clases. Con margen 0 el navegador deja
 * de imprimir su encabezado y pie (fecha, URL).
 *
 * Lora va dentro del repo (no de Google Fonts) para que el récipe se vea
 * igual aunque la conexión esté lenta al imprimir.
 */
const lora = localFont({
  src: "../../fonts/Lora-Variable.ttf",
  variable: "--font-rx-serif",
  display: "block",
});

export interface DatosRecetaImprimible {
  fechaEmision: Date;
  contenido: ContenidoReceta;
  anulada: { fecha: Date; motivo: string | null } | null;
  paciente: {
    nombre: string;
    apellido: string;
    documentoIdentidad: string | null;
    fechaNacimiento: Date | null;
  };
  medico: {
    nombre: string;
    especialidad: string | null;
    numeroColegiado: string | null;
    numeroMpps: string | null;
    cedula: string | null;
    telefono: string | null;
  };
  consultorio: {
    nombre: string;
    direccion: string | null;
    /** Lugar de emisión: va junto a la fecha ("Valera, 28 de octubre…"). */
    municipio: string | null;
  };
  /** SVG del QR a la ficha del Directorio, ya armado en el servidor. Null
   *  = no se imprime (sin ficha o vencida). */
  qrSvg: string | null;
}

const ESTILOS = `
.rx-hojas { display: none; }
@media print {
  @page { size: letter landscape; margin: 0; }
  html, body { background: #fff !important; }
  /* Solo el récipe llega al papel, sin importar qué avisos o barras tenga
     el resto de la pantalla. */
  body * { visibility: hidden; }
  .rx-hojas, .rx-hojas * { visibility: visible; }
  /* Fuera del flujo de la página para que lo oculto (que con visibility
     sigue ocupando lugar) no empuje el récipe a la hoja 2. Adentro, cada
     hoja corta página. */
  .rx-hojas { display: block; position: absolute; top: 0; left: 0; }
  .rx-hoja {
    position: relative;
    display: grid;
    break-after: page;
    grid-template-columns: 1fr 1fr;
    width: 11in;
    height: 8.45in;
    overflow: hidden;
    color: #16181d;
    font-family: var(--font-inter), "Inter", system-ui, sans-serif;
    font-size: 10pt;
    line-height: 1.4;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .rx-hoja:last-child { break-after: auto; }
  .rx-continua { margin-top: 0.08in; font-size: 9pt; color: #6b7080; }
  .rx-mitad {
    position: relative;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 8.45in;
    padding: 0.38in 0.5in 0.3in;
  }
  .rx-mitad::before {
    content: "";
    position: absolute;
    left: 0.5in;
    right: 0.5in;
    top: 0.24in;
    height: 4pt;
    border-radius: 2pt;
    background: #4f46e5;
  }
  .rx-mitad + .rx-mitad { border-left: 1px dashed #a8a8a8; }
  .rx-serif { font-family: var(--font-rx-serif), Georgia, serif; }

  .rx-membrete { display: flex; justify-content: space-between; align-items: flex-end; gap: 0.2in; padding-bottom: 0.1in; }
  .rx-medico { font-size: 16pt; font-weight: 700; line-height: 1.15; }
  .rx-especialidad { margin-top: 2pt; font-size: 9.5pt; font-weight: 600; color: #4f46e5; }
  .rx-credenciales { flex: none; text-align: right; font-size: 8pt; line-height: 1.35; color: #444; }

  .rx-paciente {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.06in 0.2in;
    border: 0.75pt solid #c9ccd3;
    border-radius: 6pt;
    padding: 0.08in 0.14in;
  }
  .rx-ancho { grid-column: span 2; }
  .rx-etiqueta { display: block; font-size: 7pt; letter-spacing: 0.07em; text-transform: uppercase; color: #6b7080; }
  .rx-dato { font-size: 10.5pt; font-weight: 500; min-height: 1.4em; }
  .rx-raya { display: block; height: 1.2em; border-bottom: 0.5pt solid #9a9ea8; }

  .rx-rotulo { margin-top: 0.16in; font-size: 9pt; font-weight: 700; letter-spacing: 0.1em; text-transform: uppercase; color: #4f46e5; }
  .rx-rotulo b { margin-right: 4pt; font-size: 18pt; color: #16181d; vertical-align: -2pt; letter-spacing: 0; }

  .rx-lista { margin: 0.04in 0 0; padding: 0; list-style: none; counter-reset: rx; }
  .rx-lista li {
    position: relative;
    counter-increment: rx;
    padding: 0.07in 0 0.07in 0.32in;
    border-bottom: 0.5pt solid #e1e3e8;
    break-inside: avoid;
  }
  .rx-lista li::before {
    content: counter(rx);
    position: absolute;
    left: 0;
    top: 0.09in;
    width: 0.2in;
    height: 0.2in;
    border: 0.75pt solid #16181d;
    border-radius: 50%;
    font-size: 8.5pt;
    font-weight: 700;
    line-height: 0.19in;
    text-align: center;
  }
  .rx-nombre { font-size: 13pt; font-weight: 700; line-height: 1.25; }
  .rx-indicacion { margin-top: 2pt; font-size: 11.5pt; }
  .rx-generales { margin-top: 0.12in; border-radius: 6pt; padding: 0.08in 0.12in; background: #f1f2f6; font-size: 11pt; break-inside: avoid; }

  .rx-pie { margin-top: auto; display: flex; justify-content: space-between; align-items: flex-end; gap: 0.2in; break-inside: avoid; }
  .rx-qr { display: flex; align-items: center; gap: 0.09in; width: 2.1in; }
  .rx-qr svg { flex: none; width: 0.72in; height: 0.72in; }
  .rx-qr p { font-size: 7.5pt; line-height: 1.3; color: #444; }
  .rx-qr b { display: block; font-size: 8.5pt; color: #16181d; }
  .rx-firma { width: 2.3in; margin-left: auto; text-align: center; }
  .rx-sello { height: 0.95in; }
  .rx-firma p { border-top: 0.75pt solid #16181d; padding-top: 3pt; font-size: 8pt; color: #444; }
  .rx-contacto { margin-top: 0.1in; border-top: 0.5pt solid #e1e3e8; padding-top: 4pt; font-size: 7.5pt; text-align: center; color: #6b7080; }
  .rx-marca { display: flex; align-items: center; justify-content: center; gap: 3pt; margin-top: 3pt; font-size: 6.5pt; letter-spacing: 0.04em; color: #9a9ea8; }
  .rx-marca svg { width: 7.5pt; height: 7.5pt; }

  .rx-anulada {
    margin-top: 0.12in;
    border: 2pt solid #16181d;
    padding: 4pt 8pt;
    font-size: 9.5pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }
  .rx-anulada span { display: block; font-weight: 400; letter-spacing: 0; text-transform: none; }
}
`;

function fechaLarga(fecha: Date): string {
  return fecha.toLocaleDateString("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "America/Caracas",
  });
}

/** La cédula se guarda sin puntos ni guiones ("V12345678", ver
 *  normalizarDocumentoIdentidad); en papel va como se escribe en
 *  Venezuela: "V-12.345.678". Un pasaporte u otro formato sale tal cual. */
function cedulaLegible(valor: string | null): string | null {
  if (!valor) return null;
  const partes = /^([VEJPG])(\d{5,9})$/.exec(valor);
  if (!partes) return valor;
  return `${partes[1]}-${Number(partes[2]).toLocaleString("es-VE")}`;
}

/** Edad cumplida el día en que se emitió el récipe. */
function edadEn(nacimiento: Date, referencia: Date): number {
  let edad = referencia.getFullYear() - nacimiento.getFullYear();
  const aunNoCumple =
    referencia.getMonth() < nacimiento.getMonth() ||
    (referencia.getMonth() === nacimiento.getMonth() && referencia.getDate() < nacimiento.getDate());
  if (aunNoCumple) edad -= 1;
  return edad;
}

/** Un dato del recuadro del paciente: si falta, queda la raya para
 *  escribirlo a mano. */
function Dato({ etiqueta, valor, ancho }: { etiqueta: string; valor: string | null; ancho?: boolean }) {
  return (
    <div className={ancho ? "rx-ancho" : undefined}>
      <span className="rx-etiqueta">{etiqueta}</span>
      {valor ? <p className="rx-dato">{valor}</p> : <span className="rx-raya" />}
    </div>
  );
}

function Mitad({
  datos,
  esRecipe,
  hoja,
  numero,
  total,
}: {
  datos: DatosRecetaImprimible;
  esRecipe: boolean;
  hoja: HojaReceta;
  numero: number;
  total: number;
}) {
  const { medico, paciente, consultorio, anulada, qrSvg } = datos;
  const credenciales = [
    medico.numeroMpps ? `MPPS ${medico.numeroMpps}` : null,
    medico.numeroColegiado ? `C.M. ${medico.numeroColegiado}` : null,
    medico.cedula ? `C.I. ${medico.cedula}` : null,
  ].filter(Boolean);
  const contacto = [
    // El nombre del consultorio solo aporta si no es el mismo del médico.
    consultorio.nombre !== medico.nombre ? consultorio.nombre : null,
    consultorio.direccion,
    medico.telefono ? `Tel. ${medico.telefono}` : null,
  ].filter(Boolean);
  const lugarYFecha = `${consultorio.municipio ? `${consultorio.municipio}, ` : ""}${fechaLarga(datos.fechaEmision)}`;

  return (
    <section className="rx-mitad">
      <header className="rx-membrete">
        <div>
          <p className="rx-medico rx-serif">{medico.nombre}</p>
          {medico.especialidad && <p className="rx-especialidad">{medico.especialidad}</p>}
        </div>
        {credenciales.length > 0 && (
          <div className="rx-credenciales">
            {credenciales.map((c) => (
              <p key={c}>{c}</p>
            ))}
          </div>
        )}
      </header>

      <div className="rx-paciente">
        <Dato etiqueta="Paciente" valor={`${paciente.nombre} ${paciente.apellido}`} ancho />
        <Dato etiqueta="C.I." valor={cedulaLegible(paciente.documentoIdentidad)} />
        <Dato
          etiqueta="Edad"
          valor={
            paciente.fechaNacimiento
              ? `${edadEn(paciente.fechaNacimiento, datos.fechaEmision)} años`
              : null
          }
        />
        <Dato etiqueta="Lugar y fecha" valor={lugarYFecha} ancho />
      </div>

      {/* Un récipe anulado se conserva en la historia; si alguien lo
          imprime, cada mitad del papel tiene que decir que no vale. */}
      {anulada && (
        <p className="rx-anulada">
          Anulado — sin validez
          <span>
            {fechaLarga(anulada.fecha)}
            {anulada.motivo ? ` · ${anulada.motivo}` : ""}
          </span>
        </p>
      )}

      <h2 className="rx-rotulo">
        <b className="rx-serif">{esRecipe ? "℞" : "✓"}</b>
        {esRecipe ? "Récipe" : "Indicaciones"}
      </h2>
      {/* La numeración sigue de una hoja a otra (3, 4…), así "el 4" es el
          mismo medicamento en el récipe y en las indicaciones. */}
      {hoja.medicamentos.length === 0 && esRecipe && (
        <p className="rx-continua">Esta hoja solo continúa las indicaciones.</p>
      )}
      <ol className="rx-lista" style={{ counterReset: `rx ${hoja.desde - 1}` }}>
        {hoja.medicamentos.map((medicamento, i) => (
          <li key={i}>
            <p className="rx-nombre">{medicamento.nombre}</p>
            {!esRecipe && medicamento.indicaciones && (
              <p className="rx-indicacion">{medicamento.indicaciones}</p>
            )}
          </li>
        ))}
      </ol>

      {!esRecipe && hoja.generales && <p className="rx-generales">{hoja.generales}</p>}

      <footer className="rx-pie">
        {qrSvg && (
          <div className="rx-qr">
            {/* SVG armado en el servidor por la librería qrcode a partir
                de una URL nuestra: no lleva nada que venga del usuario. */}
            <span dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p>
              <b>Agenda tu control</b>
              Escanea para ver horarios y pedir tu cita.
            </p>
          </div>
        )}
        <div className="rx-firma">
          <div className="rx-sello" />
          <p>Firma y sello</p>
        </div>
      </footer>
      {contacto.length > 0 && <p className="rx-contacto">{contacto.join(" · ")}</p>}
      <p className="rx-marca">
        {total > 1 && <span>Hoja {numero} de {total} ·</span>}
        <IsotipoOficial idBase={`rx-iso-${esRecipe ? "r" : "i"}-${numero}`} />
        conxulty.com
      </p>
    </section>
  );
}

export function RecetaImprimible({ datos }: { datos: DatosRecetaImprimible }) {
  const hojas = paginarReceta(datos.contenido, { anulada: datos.anulada !== null });
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: ESTILOS }} />
      <div className={`rx-hojas ${lora.variable}`}>
        {hojas.map((hoja, i) => (
          <div key={i} className="rx-hoja">
            <Mitad datos={datos} esRecipe hoja={hoja} numero={i + 1} total={hojas.length} />
            <Mitad datos={datos} esRecipe={false} hoja={hoja} numero={i + 1} total={hojas.length} />
          </div>
        ))}
      </div>
    </>
  );
}
