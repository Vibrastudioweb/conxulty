import type { ContenidoReceta } from "./documentos";

/**
 * Reparte un récipe en hojas (27-nov-2026).
 *
 * EL PROBLEMA: la hoja impresa tiene alto fijo (media carta por mitad). Con
 * muchos medicamentos, o unas indicaciones generales largas, lo que no
 * cabía se cortaba SIN AVISAR — y lo primero que se perdía era el pie: la
 * firma y el sello. Un récipe sin firma no sirve.
 *
 * QUÉ HACE: estima cuánto alto ocupa cada medicamento en las DOS mitades
 * (el récipe lleva nombre y presentación, más la firma al pie; las
 * indicaciones llevan además cómo tomarlo, sin firma) y llena hojas hasta
 * que una de las dos no da más. Las dos mitades de una hoja llevan los
 * mismos medicamentos, así coinciden al cortar. Las indicaciones generales
 * van al final y, si no caben, siguen en otra hoja partidas por palabras.
 *
 * Las medidas son ESTIMACIONES conservadoras (letras por línea a la baja):
 * equivocarse acá cuesta una hoja de más, nunca un récipe cortado — y la
 * prueba `recipes.test.mjs` revisa en el navegador que ninguna mitad se
 * desborde. Si se cambian tamaños de letra en RecetaImprimible, hay que
 * revisar estas cifras (calibradas contra el PDF impreso el 27-nov-2026).
 */

/** Alto útil para la lista, en pulgadas, en cada mitad. */
const PRESUPUESTO_RECIPE = 3.3; // tiene la firma al pie
const PRESUPUESTO_INDICACIONES = 4.0;
/** El sello de "anulado" ocupa su lugar arriba de la lista. */
const ALTO_SELLO_ANULADO = 0.5;

const LINEA_NOMBRE = 0.27; // 16pt × 1.2
const LETRAS_NOMBRE = 30;
const LINEA_PRESENTACION = 0.2; // 11.5pt × 1.25
const LETRAS_PRESENTACION = 48;
const LINEA_INDICACION = 0.21; // 11.5pt × 1.3
const LETRAS_INDICACION = 48;
const RELLENO_MEDICAMENTO = 0.24;

const LINEA_GENERALES = 0.2; // 11pt × 1.3
const LETRAS_GENERALES = 44;
const RELLENO_GENERALES = 0.45;

function lineas(texto: string, letrasPorLinea: number): number {
  return Math.max(1, Math.ceil(texto.length / letrasPorLinea));
}

/**
 * "Amoxicilina 500 mg, cápsulas (caja x 21)" → nombre + presentación. El
 * formulario tiene un solo campo; la primera coma separa lo que va en
 * negrita de lo que va en gris. Sin coma, todo es nombre.
 */
export function separarPresentacion(texto: string): { nombre: string; presentacion: string | null } {
  const coma = texto.indexOf(",");
  if (coma <= 0) return { nombre: texto.trim(), presentacion: null };
  const presentacion = texto.slice(coma + 1).trim();
  return {
    nombre: texto.slice(0, coma).trim(),
    presentacion: presentacion ? presentacion.charAt(0).toUpperCase() + presentacion.slice(1) : null,
  };
}

function altoNombre(texto: string): number {
  const { nombre, presentacion } = separarPresentacion(texto);
  return (
    lineas(nombre, LETRAS_NOMBRE) * LINEA_NOMBRE +
    (presentacion ? lineas(presentacion, LETRAS_PRESENTACION) * LINEA_PRESENTACION : 0)
  );
}

function altos(m: { nombre: string; indicaciones: string }): { recipe: number; indicaciones: number } {
  const nombre = altoNombre(m.nombre);
  return {
    recipe: RELLENO_MEDICAMENTO + nombre,
    indicaciones:
      RELLENO_MEDICAMENTO +
      lineas(separarPresentacion(m.nombre).nombre, LETRAS_NOMBRE) * LINEA_NOMBRE +
      (m.indicaciones ? lineas(m.indicaciones, LETRAS_INDICACION) * LINEA_INDICACION : 0),
  };
}

export interface HojaReceta {
  medicamentos: ContenidoReceta["medicamentos"];
  /** Trozo de las indicaciones generales que va en esta hoja, si alguno. */
  generales: string | null;
}

/** Parte un texto por palabras en trozos de, como mucho, `maxLineas`. */
function partirTexto(texto: string, maxLineas: number): [string, string] {
  const maxLetras = Math.max(1, maxLineas) * LETRAS_GENERALES;
  if (texto.length <= maxLetras) return [texto, ""];
  const corte = texto.lastIndexOf(" ", maxLetras);
  const donde = corte > maxLetras * 0.5 ? corte : maxLetras;
  return [texto.slice(0, donde).trim(), texto.slice(donde).trim()];
}

export function paginarReceta(contenido: ContenidoReceta, opciones: { anulada: boolean }): HojaReceta[] {
  const menos = opciones.anulada ? ALTO_SELLO_ANULADO : 0;
  const tope = { recipe: PRESUPUESTO_RECIPE - menos, indicaciones: PRESUPUESTO_INDICACIONES - menos };
  const hojas: HojaReceta[] = [];
  let actual: HojaReceta = { medicamentos: [], generales: null };
  let usado = { recipe: 0, indicaciones: 0 };

  for (const medicamento of contenido.medicamentos) {
    const alto = altos(medicamento);
    // Hoja nueva si no cabe en alguna de las dos mitades — salvo que la
    // hoja esté vacía: un medicamento que solo ya no cabe va solo en su
    // hoja (con los topes de letras del formulario eso no pasa).
    const noCabe =
      usado.recipe + alto.recipe > tope.recipe || usado.indicaciones + alto.indicaciones > tope.indicaciones;
    if (actual.medicamentos.length > 0 && noCabe) {
      hojas.push(actual);
      actual = { medicamentos: [], generales: null };
      usado = { recipe: 0, indicaciones: 0 };
    }
    actual.medicamentos.push(medicamento);
    usado.recipe += alto.recipe;
    usado.indicaciones += alto.indicaciones;
  }

  let resto = contenido.indicacionesGenerales?.trim() ?? "";
  while (resto) {
    const lineasLibres = Math.floor((tope.indicaciones - usado.indicaciones - RELLENO_GENERALES) / LINEA_GENERALES);
    if (lineasLibres < 2) {
      hojas.push(actual);
      actual = { medicamentos: [], generales: null };
      usado = { recipe: 0, indicaciones: 0 };
      continue;
    }
    const [trozo, siguiente] = partirTexto(resto, lineasLibres);
    actual.generales = trozo;
    usado.indicaciones += RELLENO_GENERALES + lineas(trozo, LETRAS_GENERALES) * LINEA_GENERALES;
    resto = siguiente;
  }

  hojas.push(actual);
  return hojas;
}
