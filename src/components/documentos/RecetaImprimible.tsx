import type { ContenidoReceta } from "@/modules/documentos/documentos";
import { LogoOficial } from "@/components/brand/LogoOficial";
import { paginarReceta, separarPresentacion, type HojaReceta } from "@/modules/documentos/paginarReceta";

/**
 * El récipe en papel.
 *
 * FORMATO (16-nov-2026): hoja carta horizontal partida en dos mitades de
 * media carta, que es como se entrega un récipe en Venezuela:
 *   · izquierda — RÉCIPE: medicamento y presentación, para la farmacia.
 *     Lleva la firma y el sello.
 *   · derecha — INDICACIONES: cómo tomar cada uno, para el paciente.
 * Se cortan por la línea punteada y viajan por separado, por eso las dos
 * llevan membrete, paciente y fecha.
 *
 * DISEÑO (27-nov-2026): el que eligió el founder sobre una maqueta propia.
 * Membrete con barra azul, paciente en tres columnas, medicamento en letra
 * grande, presentación en gris (sale de la primera coma del campo, ver
 * separarPresentacion), recuadro "Además" para las indicaciones generales,
 * y al pie el QR "Agenda tu control" (solo con ficha vigente) y "Generado
 * con conxulty" con el logo oficial.
 *
 * Si no cabe en una hoja, sigue en otra (ver paginarReceta): antes lo que
 * sobraba se cortaba sin aviso, empezando por la firma.
 *
 * Solo existe en papel (`rx-hojas` se oculta en pantalla). CSS propio con
 * medidas en pulgadas porque el tamaño físico es el requisito y `@page` no
 * se puede expresar con clases. Con margen 0 el navegador deja de imprimir
 * su encabezado y pie (fecha, URL).
 */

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

const AZUL = "#1f5be0";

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
    grid-template-columns: 1fr 1fr;
    width: 11in;
    height: 8.45in;
    overflow: hidden;
    break-after: page;
    color: #14161b;
    font-family: var(--font-inter), "Inter", system-ui, sans-serif;
    font-size: 10pt;
    line-height: 1.3;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .rx-hoja:last-child { break-after: auto; }
  .rx-mitad {
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    height: 8.45in;
    padding: 0.36in 0.42in 0.28in;
  }
  .rx-mitad + .rx-mitad { border-left: 1px dashed #9a9ea8; }

  /* Membrete */
  .rx-membrete { display: flex; align-items: stretch; gap: 0.14in; padding-bottom: 0.14in; border-bottom: 0.75pt solid #c9ccd3; }
  .rx-barra { flex: none; width: 5pt; background: ${AZUL}; }
  .rx-quien { flex: 1; min-width: 0; }
  .rx-medico { font-size: 17pt; font-weight: 800; letter-spacing: -0.015em; line-height: 1.1; }
  .rx-especialidad { margin-top: 3pt; font-size: 12.5pt; color: #4a4f5c; }
  .rx-credenciales { flex: none; align-self: center; padding-left: 0.12in; border-left: 0.75pt solid #c9ccd3; font-size: 9pt; line-height: 1.45; }

  /* Paciente */
  .rx-paciente { display: grid; grid-template-columns: 1.35fr 1fr 0.8fr; margin-top: 0.14in; }
  .rx-paciente > div + div { padding-left: 0.14in; border-left: 0.75pt solid #c9ccd3; }
  .rx-etiqueta { display: block; font-size: 8pt; text-transform: uppercase; letter-spacing: 0.02em; color: #2c3038; }
  .rx-dato { font-size: 13pt; line-height: 1.25; }
  .rx-dato-fuerte { font-weight: 700; }
  .rx-raya { display: block; height: 1.25em; margin-right: 0.12in; border-bottom: 0.5pt solid #9a9ea8; }
  .rx-fecha { display: flex; align-items: center; gap: 0.12in; margin-top: 0.12in; font-size: 11.5pt; }
  .rx-fecha svg { flex: none; width: 0.22in; height: 0.22in; }

  /* Rótulos */
  .rx-rotulo { display: flex; align-items: center; gap: 0.14in; margin-top: 0.2in; }
  .rx-rx { font-size: 25pt; font-weight: 800; line-height: 1; color: ${AZUL}; letter-spacing: -0.06em; }
  .rx-rx span { font-size: 19pt; vertical-align: -5pt; }
  .rx-rotulo-linea { width: 0.75pt; align-self: stretch; background: ${AZUL}; }
  .rx-titulo { font-size: 17pt; font-weight: 800; text-transform: uppercase; color: ${AZUL}; }
  .rx-titulo-grande { margin-top: 0.2in; font-size: 18pt; font-weight: 800; text-transform: uppercase; color: ${AZUL}; }

  /* Medicamentos */
  .rx-lista { margin: 0.06in 0 0; padding: 0; list-style: none; }
  .rx-lista li { padding: 0.1in 0.04in 0.1in; border-bottom: 0.75pt solid #c9ccd3; break-inside: avoid; }
  .rx-lista-puntos li { position: relative; padding-left: 0.32in; border-bottom-color: #dfe2e8; }
  .rx-lista-puntos li::before {
    content: "";
    position: absolute;
    left: 0.06in;
    top: 0.19in;
    width: 7pt;
    height: 7pt;
    border-radius: 50%;
    background: ${AZUL};
  }
  .rx-nombre { font-size: 16pt; font-weight: 800; line-height: 1.2; }
  .rx-presentacion { margin-top: 1pt; font-size: 11.5pt; color: #4a4f5c; }
  .rx-indicacion { margin-top: 2pt; font-size: 11.5pt; }
  .rx-continua { margin-top: 0.1in; font-size: 9.5pt; color: #6b7080; }

  /* Además */
  .rx-ademas {
    display: flex;
    align-items: center;
    gap: 0.14in;
    margin-top: 0.16in;
    border-radius: 9pt;
    padding: 0.12in 0.16in;
    background: #edf2fd;
    break-inside: avoid;
  }
  .rx-ademas svg { flex: none; width: 0.26in; height: 0.26in; }
  .rx-ademas-texto { padding-left: 0.14in; border-left: 0.75pt solid ${AZUL}; font-size: 11pt; }
  .rx-ademas-texto b { display: block; font-size: 11.5pt; color: ${AZUL}; }

  /* Firma y pie */
  .rx-firma { margin-top: auto; padding-top: 0.2in; text-align: center; break-inside: avoid; }
  .rx-sello { height: 0.85in; }
  .rx-firma p { width: 2.3in; margin: 0 auto; border-top: 0.75pt solid #14161b; padding-top: 4pt; font-size: 10pt; color: #2c3038; }
  .rx-pie { display: flex; align-items: center; gap: 0.14in; margin-top: auto; padding-top: 0.18in; }
  .rx-firma + .rx-pie { margin-top: 0; }
  .rx-qr { display: flex; align-items: center; gap: 0.12in; }
  .rx-qr-codigo svg { display: block; width: 0.62in; height: 0.62in; }
  .rx-qr-texto { padding-left: 0.12in; border-left: 1pt solid ${AZUL}; font-size: 8.5pt; line-height: 1.3; color: #2c3038; }
  .rx-qr-texto b { display: block; font-size: 9.5pt; color: #14161b; }
  .rx-generado { margin-left: auto; display: flex; flex-direction: column; align-items: flex-end; gap: 1pt; padding-left: 0.14in; color: #14161b; }
  .rx-qr + .rx-generado { border-left: 0.75pt solid #c9ccd3; }
  .rx-generado span { font-size: 8.5pt; color: #4a4f5c; }
  .rx-contacto { margin-top: 0.08in; font-size: 7.5pt; text-align: center; color: #6b7080; }

  .rx-anulada {
    margin-top: 0.12in;
    border: 2pt solid #14161b;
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

function IconoCalendario() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke={AZUL} strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="16" rx="2.5" />
      <path d="M3 9.5h18M8 2.5v4M16 2.5v4" />
    </svg>
  );
}

function IconoNota() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke={AZUL}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.6v.1" />
    </svg>
  );
}

/** Un dato del paciente: si falta, queda la raya para escribirlo a mano. */
function Dato({ etiqueta, valor, fuerte }: { etiqueta: string; valor: string | null; fuerte?: boolean }) {
  return (
    <div>
      <span className="rx-etiqueta">{etiqueta}</span>
      {valor ? <p className={`rx-dato${fuerte ? " rx-dato-fuerte" : ""}`}>{valor}</p> : <span className="rx-raya" />}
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
    // Sin nombre del consultorio (27-nov-2026, decisión del founder): el
    // récipe es del médico; al pie basta dónde queda y cómo llamarlo.
    consultorio.direccion,
    medico.telefono ? `Tel. ${medico.telefono}` : null,
    total > 1 ? `Hoja ${numero} de ${total}` : null,
  ].filter(Boolean);
  const sufijo = `${esRecipe ? "r" : "i"}-${numero}`;

  return (
    <section className="rx-mitad">
      <header className="rx-membrete">
        <span className="rx-barra" />
        <div className="rx-quien">
          <p className="rx-medico">{medico.nombre}</p>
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
        <Dato etiqueta="Paciente" valor={`${paciente.nombre} ${paciente.apellido}`} fuerte />
        <Dato etiqueta="C.I." valor={cedulaLegible(paciente.documentoIdentidad)} />
        <Dato
          etiqueta="Edad"
          valor={paciente.fechaNacimiento ? `${edadEn(paciente.fechaNacimiento, datos.fechaEmision)} años` : null}
        />
      </div>
      <p className="rx-fecha">
        <IconoCalendario />
        {consultorio.municipio ? `${consultorio.municipio}, ` : ""}
        {fechaLarga(datos.fechaEmision)}
      </p>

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

      {esRecipe ? (
        <h2 className="rx-rotulo">
          <span className="rx-rx">
            R<span>x</span>
          </span>
          <span className="rx-rotulo-linea" />
          <span className="rx-titulo">Récipe</span>
        </h2>
      ) : (
        <h2 className="rx-titulo-grande">Indicaciones</h2>
      )}

      {hoja.medicamentos.length === 0 && esRecipe && (
        <p className="rx-continua">Esta hoja solo continúa las indicaciones.</p>
      )}
      <ul className={`rx-lista${esRecipe ? "" : " rx-lista-puntos"}`}>
        {hoja.medicamentos.map((medicamento, i) => {
          const { nombre, presentacion } = separarPresentacion(medicamento.nombre);
          return (
            <li key={i}>
              <p className="rx-nombre">{nombre}</p>
              {esRecipe && presentacion && <p className="rx-presentacion">{presentacion}</p>}
              {!esRecipe && medicamento.indicaciones && <p className="rx-indicacion">{medicamento.indicaciones}</p>}
            </li>
          );
        })}
      </ul>

      {!esRecipe && hoja.generales && (
        <div className="rx-ademas">
          <IconoNota />
          <p className="rx-ademas-texto">
            <b>Además</b>
            {hoja.generales}
          </p>
        </div>
      )}

      {/* La firma va en el récipe: es lo que la farmacia exige. Las
          indicaciones son para el paciente. */}
      {esRecipe && (
        <div className="rx-firma">
          <div className="rx-sello" />
          <p>Firma y sello</p>
        </div>
      )}

      <footer className="rx-pie">
        {qrSvg && (
          <div className="rx-qr">
            {/* SVG armado en el servidor por la librería qrcode a partir
                de una URL nuestra: no lleva nada que venga del usuario. */}
            <span className="rx-qr-codigo" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p className="rx-qr-texto">
              <b>Agenda tu control</b>
              Escanea para ver horarios
              <br />y pedir tu cita.
            </p>
          </div>
        )}
        <div className="rx-generado">
          <span>Generado con</span>
          <LogoOficial alto={30} idBase={`rx-logo-${sufijo}`} />
        </div>
      </footer>
      {contacto.length > 0 && <p className="rx-contacto">{contacto.join(" · ")}</p>}
    </section>
  );
}

export function RecetaImprimible({ datos }: { datos: DatosRecetaImprimible }) {
  const hojas = paginarReceta(datos.contenido, { anulada: datos.anulada !== null });
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: ESTILOS }} />
      <div className="rx-hojas">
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
