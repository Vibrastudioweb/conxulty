/**
 * Récipes: desde la consulta y sueltos (sin consulta).
 *
 * POR QUÉ ESTE FLUJO: el récipe es el papel que el paciente se lleva, y
 * los tres fallos que se arreglaron el 27-nov-2026 eran silenciosos:
 *
 *  - "+ Emitir receta" era un enlace que salía de la consulta SIN guardar.
 *    El orden natural del médico —nota, récipe, cerrar— le borraba la
 *    nota, y si cerraba después la consulta quedaba sellada vacía.
 *  - Cerrar sin récipe iba directo a Hoy: hacerlo después costaba cinco
 *    pasos con el paciente esperando.
 *  - Para recetar sin atender (el crónico que viene por su receta) había
 *    que abrir una consulta vacía, que contaba como atendida en reportes.
 *
 * Y uno de datos: los signos vitales salían dos veces en Medicina general
 * (arriba y en la plantilla). Al quitar el duplicado no se puede perder lo
 * que ya se había escrito en el campo retirado.
 *
 *   node pruebas/recipes.test.mjs
 */

import {
  comprobar,
  correr,
  ejecutar,
  esperarEnBase,
  esperarTexto,
  exigirAppViva,
  navegadorConSesion,
  valor,
  BASE_URL,
} from "./entorno.mjs";
import { EMAIL_MEDICO, MEDICO, ORG, PACIENTE, PACIENTE_2, USUARIO, limpiar, sembrar } from "./sembrar.mjs";

const CONSULTA = "prueba-consulta-recipe";

await correr("Récipes, con y sin consulta", async () => {
  await exigirAppViva();
  await sembrar();
  await ejecutar(`update organizaciones set plan = 'PRO' where id = '${ORG}'`);

  const { navegador, pagina } = await navegadorConSesion({
    email: EMAIL_MEDICO,
    usuarioId: USUARIO,
    organizacionId: ORG,
    rol: "MEDICO",
    nombre: "Dra. de Prueba",
  });

  async function consultaEnCurso(camposEspecialidad = null) {
    await ejecutar(`delete from documentos where "organizacionId" = '${ORG}'`);
    await ejecutar(`delete from consultas where "organizacionId" = '${ORG}'`);
    await ejecutar(`
      insert into consultas (id, "organizacionId", "pacienteId", "medicoId", estado, "camposEspecialidad", "updatedAt")
      values ('${CONSULTA}', '${ORG}', '${PACIENTE}', '${MEDICO}', 'EN_CURSO',
              ${camposEspecialidad ? `'${JSON.stringify(camposEspecialidad)}'` : "null"}, now())`);
  }

  async function llenarRecipe(nombre, indicaciones) {
    await pagina.locator('[name="medicamentoNombre1"]').fill(nombre);
    await pagina.locator('[name="medicamentoIndicaciones1"]').fill(indicaciones);
    await pagina.getByRole("button", { name: "Emitir récipe" }).click();
    await pagina.waitForURL(/\/recipes\/(?!nuevo)[^/?]+/, { timeout: 15000 });
  }

  // ── 1. Emitir récipe desde la consulta guarda la nota primero ─────
  await consultaEnCurso();
  await pagina.goto(`${BASE_URL}/consultas/${CONSULTA}`);
  await pagina.locator('[name="diagnostico"]').fill("Faringitis aguda");
  await pagina.getByRole("button", { name: "Emitir récipe" }).click();
  await pagina.waitForURL(/documentos\/nueva/, { timeout: 15000 });
  comprobar(
    "Ir al récipe desde la consulta no pierde la nota escrita",
    (await valor(`select diagnostico from consultas where id = '${CONSULTA}'`)) === "Faringitis aguda",
    await valor(`select diagnostico from consultas where id = '${CONSULTA}'`),
  );

  await llenarRecipe("Amoxicilina 500 mg", "1 cápsula cada 8 h por 7 días");
  comprobar(
    "El récipe de la consulta queda a nombre del paciente de esa consulta",
    (await valor(`select "pacienteId" || '|' || "consultaId" from documentos where "organizacionId" = '${ORG}'`)) ===
      `${PACIENTE}|${CONSULTA}`,
    await valor(`select "pacienteId" || '|' || coalesce("consultaId", '-') from documentos where "organizacionId" = '${ORG}'`),
  );

  // Cerrar con récipe ya emitido: no hay nada que preguntar, va a Hoy.
  await pagina.goto(`${BASE_URL}/consultas/${CONSULTA}`);
  await pagina.getByRole("button", { name: "Guardar y cerrar consulta" }).click();
  await pagina.waitForURL(/\/hoy/, { timeout: 15000 });
  comprobar(
    "Cerrar una consulta que ya tiene récipe va directo a Hoy",
    (await valor(`select estado from consultas where id = '${CONSULTA}'`)) === "CERRADA",
  );

  // ── 2. Cerrar sin récipe pregunta si el paciente se lleva uno ─────
  await consultaEnCurso();
  await pagina.goto(`${BASE_URL}/consultas/${CONSULTA}`);
  await pagina.getByRole("button", { name: "Guardar y cerrar consulta" }).click();
  await pagina.waitForURL(/cerrada=1/, { timeout: 15000 });
  const tras = await esperarTexto(pagina, "se lleva récipe");
  comprobar(
    "Cerrar sin récipe pregunta si el paciente se lleva uno",
    tras.includes("¿El paciente se lleva récipe?"),
    tras.slice(0, 200),
  );

  // ── 3. El duplicado de signos vitales se fue, sin perder lo viejo ─
  await consultaEnCurso({ pa: "120/80" });
  await pagina.goto(`${BASE_URL}/consultas/${CONSULTA}`);
  const conLegado = await esperarTexto(pagina, "Registrado antes");
  comprobar(
    "Medicina general ya no pide la presión dos veces",
    (await pagina.locator('[name="especialidad_pa"]').count()) === 0 &&
      (await pagina.locator('[name="presionArterial"]').count()) === 1,
  );
  comprobar(
    "Lo que se escribió antes en el campo retirado se sigue viendo",
    conLegado.includes("Registrado antes") && conLegado.includes("120/80"),
  );
  await pagina.locator('[name="diagnostico"]').fill("Control");
  await pagina.getByRole("button", { name: "Guardar", exact: true }).click();
  await esperarEnBase(`select diagnostico from consultas where id = '${CONSULTA}'`, "Control");
  comprobar(
    "Y guardar la consulta no lo borra",
    (await valor(`select "camposEspecialidad"->>'pa' from consultas where id = '${CONSULTA}'`)) === "120/80",
    await valor(`select "camposEspecialidad"::text from consultas where id = '${CONSULTA}'`),
  );

  // ── 4. Récipe suelto para un paciente que ya existe ───────────────
  await ejecutar(`delete from documentos where "organizacionId" = '${ORG}'`);
  await ejecutar(`delete from consultas where "organizacionId" = '${ORG}'`);
  await pagina.goto(`${BASE_URL}/hoy`);
  await pagina.getByRole("link", { name: /Generar récipe/ }).click();
  await pagina.waitForURL(/\/recipes\/nuevo/, { timeout: 15000 });
  // La barra de arriba tiene su propio buscador de pacientes: se usa el
  // de la página.
  await pagina.locator('main [name="q"]').fill("Gómez");
  await pagina.locator("main").getByRole("button", { name: "Buscar" }).click();
  await pagina.getByRole("link", { name: /Luis Gómez/ }).click();
  await pagina.waitForURL(/pacienteId=/, { timeout: 15000 });
  await llenarRecipe("Losartán 50 mg", "1 tableta diaria");

  comprobar(
    "Se puede emitir un récipe sin consulta a un paciente existente",
    (await valor(
      `select count(*) from documentos where "organizacionId" = '${ORG}' and "pacienteId" = '${PACIENTE_2}' and "consultaId" is null`,
    )) === "1",
    await valor(`select count(*) from documentos where "organizacionId" = '${ORG}'`),
  );
  comprobar(
    "Y no inventa una consulta que no ocurrió",
    (await valor(`select count(*) from consultas where "organizacionId" = '${ORG}'`)) === "0",
  );
  const urlSuelto = pagina.url();
  const pantallaSuelta = await esperarTexto(pagina, "Losartán 50 mg");
  comprobar(
    "El récipe suelto se ve con el nombre del paciente y para imprimir",
    pantallaSuelta.includes("Losartán 50 mg") && pantallaSuelta.includes("Luis") &&
      (await pagina.getByRole("button", { name: /Imprimir/ }).count()) > 0,
    pantallaSuelta.slice(0, 200),
  );

  await pagina.goto(`${BASE_URL}/pacientes/${PACIENTE_2}?tab=documentos`);
  await pagina.locator("a[href^='/recipes/']").first().waitFor({ timeout: 10000 }).catch(() => {});
  const hrefs = await pagina.locator("a[href^='/recipes/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")));
  comprobar(
    "Queda en la ficha del paciente",
    hrefs.some((h) => urlSuelto.endsWith(h)),
    JSON.stringify(hrefs),
  );

  // ── 5. Récipe suelto para un paciente nuevo ───────────────────────
  await pagina.goto(`${BASE_URL}/recipes/nuevo`);
  await pagina.locator("summary", { hasText: "Paciente nuevo" }).click();
  await pagina.locator('[name="nombre"]').fill("Carmen");
  await pagina.locator('[name="apellido"]').fill("Rondón");
  await pagina.locator('[name="documentoIdentidad"]').fill("V-9.876.543");
  await pagina.getByRole("button", { name: "Crear y seguir al récipe" }).click();
  await pagina.waitForURL(/pacienteId=/, { timeout: 15000 });
  await llenarRecipe("Paracetamol 500 mg", "1 tableta cada 6 h si hay fiebre");
  comprobar(
    "Se puede crear al paciente y emitirle el récipe en el mismo paso",
    (await valor(
      `select count(*) from documentos d join pacientes p on p.id = d."pacienteId"
       where d."organizacionId" = '${ORG}' and p."documentoIdentidad" = 'V9876543' and d."consultaId" is null`,
    )) === "1",
  );

  // ── 6. Un récipe a nombre de un paciente ajeno no se emite ────────
  // El pacienteId viaja en el formulario: una petición armada a mano
  // puede mandar cualquiera. Se cambia el campo oculto como lo haría ella.
  await pagina.goto(`${BASE_URL}/recipes/nuevo?pacienteId=${PACIENTE}`);
  const antes = await valor(`select count(*) from documentos where "organizacionId" = '${ORG}'`);
  await pagina.locator('[name="medicamentoNombre1"]').fill("Ibuprofeno");
  await pagina.locator('[name="medicamentoIndicaciones1"]').fill("1 cada 8 h");
  await pagina.evaluate(() => {
    const campo = document.querySelector('input[name="pacienteId"]');
    campo.value = "paciente-de-otro-consultorio";
    campo.form.requestSubmit();
  });
  await pagina.waitForURL(/error=paciente/, { timeout: 15000 });
  comprobar(
    "No emite un récipe para un paciente que no es de este consultorio",
    (await valor(`select count(*) from documentos where "organizacionId" = '${ORG}'`)) === antes,
  );

  await navegador.close();
  await limpiar();
});
