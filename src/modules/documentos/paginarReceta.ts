import type { ContenidoReceta } from "./documentos";

/**
 * Reparte un récipe en hojas (27-nov-2026).
 *
 * EL PROBLEMA: la hoja impresa tiene alto fijo (media carta por mitad). Con
 * cuatro medicamentos de indicaciones largas, o unas indicaciones generales
 * largas, lo que no cabía se cortaba SIN AVISAR — y lo primero que se
 * perdía era el pie: la firma y el sello. Un récipe sin firma no sirve.
 *
 * QUÉ HACE: estima cuánto alto ocupa cada medicamento en la mitad de
 * INDICACIONES (la más alta de las dos, porque lleva además el cómo
 * tomarlo) y llena hojas hasta un presupuesto. Las dos mitades de una hoja
 * llevan los mismos medicamentos, así la numeración coincide al cortar.
 * Las indicaciones generales van al final y, si no caben, siguen en otra
 * hoja partidas por palabras.
 *
 * Las medidas son ESTIMACIONES conservadoras (letras por línea a la baja):
 * equivocarse acá cuesta una hoja de más, nunca un récipe cortado. Si se
 * cambia el tamaño de letra en RecetaImprimible, hay que revisar estas
 * cifras (calibradas a mano contra el PDF impreso el 27-nov-2026).
 */

/** Alto útil para la lista, en pulgadas, en una mitad de media carta. */
const PRESUPUESTO = 3.7;
/** El sello de "anulado" ocupa su lugar arriba de la lista. */
const ALTO_SELLO_ANULADO = 0.5;

const LINEA_NOMBRE = 0.226; // 13pt × 1.25
const LETRAS_NOMBRE = 39;
const LINEA_INDICACION = 0.224; // 11.5pt × 1.4
const LETRAS_INDICACION = 49;
const RELLENO_MEDICAMENTO = 0.17;

const LINEA_GENERALES = 0.215; // 11pt × 1.4
const LETRAS_GENERALES = 52;
const RELLENO_GENERALES = 0.3;

function lineas(texto: string, letrasPorLinea: number): number {
  return Math.max(1, Math.ceil(texto.length / letrasPorLinea));
}

function altoMedicamento(m: { nombre: string; indicaciones: string }): number {
  return (
    RELLENO_MEDICAMENTO +
    lineas(m.nombre, LETRAS_NOMBRE) * LINEA_NOMBRE +
    (m.indicaciones ? lineas(m.indicaciones, LETRAS_INDICACION) * LINEA_INDICACION : 0)
  );
}

export interface HojaReceta {
  /** Número del primer medicamento de esta hoja (1, 4, …): la numeración
   *  sigue de una hoja a otra. */
  desde: number;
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
  const presupuesto = PRESUPUESTO - (opciones.anulada ? ALTO_SELLO_ANULADO : 0);
  const hojas: HojaReceta[] = [];
  let actual: HojaReceta = { desde: 1, medicamentos: [], generales: null };
  let usado = 0;

  contenido.medicamentos.forEach((medicamento, i) => {
    const alto = altoMedicamento(medicamento);
    // Hoja nueva si no cabe — salvo que la hoja esté vacía: un medicamento
    // que solo ya no cabe va solo en su hoja (con el tope de 500 letras de
    // indicaciones eso no pasa, pero mejor no perderlo nunca).
    if (actual.medicamentos.length > 0 && usado + alto > presupuesto) {
      hojas.push(actual);
      actual = { desde: i + 1, medicamentos: [], generales: null };
      usado = 0;
    }
    actual.medicamentos.push(medicamento);
    usado += alto;
  });

  let resto = contenido.indicacionesGenerales?.trim() ?? "";
  while (resto) {
    const lineasLibres = Math.floor((presupuesto - usado - RELLENO_GENERALES) / LINEA_GENERALES);
    if (lineasLibres < 2) {
      hojas.push(actual);
      actual = { desde: contenido.medicamentos.length + 1, medicamentos: [], generales: null };
      usado = 0;
      continue;
    }
    const [trozo, siguiente] = partirTexto(resto, lineasLibres);
    actual.generales = trozo;
    usado += RELLENO_GENERALES + lineas(trozo, LETRAS_GENERALES) * LINEA_GENERALES;
    resto = siguiente;
  }

  hojas.push(actual);
  return hojas;
}
