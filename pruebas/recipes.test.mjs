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

  // ── 4a. Si al médico le faltan datos, se le pide en el récipe ────
  // Antes la línea del MPPS simplemente no salía y el médico se enteraba
  // en la farmacia. La médica sembrada no tiene MPPS, colegio ni cédula.
  await ejecutar(`update medicos set "numeroMpps" = null, "numeroColegiado" = null, cedula = null where id = '${MEDICO}'`);
  await pagina.goto(urlSuelto);
  const aviso = await esperarTexto(pagina, "A tu récipe le falta");
  comprobar(
    "Avisa antes de imprimir qué datos del médico faltan",
    aviso.includes("A tu récipe le falta: MPPS, N.º de colegio (C.M.), Tu cédula"),
    aviso.slice(0, 200),
  );
  await pagina.locator('main input[name="numeroMpps"]').fill("654321");
  await pagina.getByRole("button", { name: "Guardar y actualizar el récipe" }).click();
  await esperarEnBase(`select "numeroMpps" from medicos where id = '${MEDICO}'`, "654321");
  await pagina.waitForURL(/datos=1/, { timeout: 15000 });
  const despues = await esperarTexto(pagina, "A tu récipe le falta");
  comprobar(
    "Lo completa ahí mismo, sin ir a configuración, y el aviso pide solo lo que queda",
    (await valor(`select "numeroMpps" from medicos where id = '${MEDICO}'`)) === "654321" &&
      despues.includes("le falta: N.º de colegio (C.M.), Tu cédula"),
    despues.slice(0, 200),
  );
  comprobar(
    "Y el récipe impreso ya sale con el MPPS",
    (await pagina.locator(".rx-credenciales").first().textContent())?.includes("MPPS 654321") === true,
  );
  // Este formulario completa, no edita: una petición armada a mano no
  // puede cambiar un MPPS que ya está cargado.
  await pagina.evaluate(() => {
    const form = document.querySelector('input[name="documentoId"]').form;
    const campo = document.createElement("input");
    campo.name = "numeroMpps";
    campo.value = "000000";
    form.appendChild(campo);
    form.querySelector('input[name="cedula"]').value = "V-15.555.555";
    form.requestSubmit();
  });
  await esperarEnBase(`select cedula from medicos where id = '${MEDICO}'`, "V-15.555.555");
  comprobar(
    "No deja pisar un dato que ya estaba cargado",
    (await valor(`select "numeroMpps" from medicos where id = '${MEDICO}'`)) === "654321",
    await valor(`select "numeroMpps" from medicos where id = '${MEDICO}'`),
  );

  // ── 4b. El papel: QR solo con ficha vigente, conxulty.com siempre ─
  // Un QR "Agenda tu control" que lleva a una ficha apagada le promete al
  // paciente una cita que no puede pedir.
  const qrEnElPapel = async () => {
    await pagina.goto(urlSuelto);
    await pagina.locator(".rx-hoja").first().waitFor({ state: "attached", timeout: 10000 });
    return {
      qr: await pagina.locator(".rx-qr svg").count(),
      marca: (await pagina.locator(".rx-generado").first().innerHTML()).includes('aria-label="Conxulty"'),
    };
  };
  await ejecutar(`update organizaciones set "fichaDirectorioSlug" = 'dra-de-prueba' where id = '${ORG}'`);
  const conFicha = await qrEnElPapel();
  comprobar("Con ficha vigente, el récipe lleva el QR para agendar", conFicha.qr === 2, JSON.stringify(conFicha));
  comprobar("Y siempre lleva el logo de Conxulty al pie", conFicha.marca === true, JSON.stringify(conFicha));
  await ejecutar(
    `update suscripciones set "finPeriodoActual" = now() - interval '20 days' where "organizacionId" = '${ORG}'`,
  );
  const vencida = await qrEnElPapel();
  comprobar("Con la ficha vencida, el QR no sale", vencida.qr === 0, JSON.stringify(vencida));
  await ejecutar(
    `update suscripciones set "finPeriodoActual" = now() + interval '30 days' where "organizacionId" = '${ORG}'`,
  );
  await ejecutar(`update organizaciones set "fichaDirectorioSlug" = null where id = '${ORG}'`);

  // ── 4c. Un récipe largo no se corta: sigue en otra hoja ──────────
  // Antes la hoja tenía alto fijo y lo que no cabía desaparecía sin aviso,
  // empezando por la firma y el sello.
  const largo = "1 tableta cada 12 horas por 14 días, tomar con abundante agua y después de las comidas; suspender si aparece erupción";
  const medsLargos = [1, 2, 3, 4].map((n) => ({ nombre: `Medicamento largo ${n} 500 mg, tabletas recubiertas (caja x 30)`, indicaciones: largo }));
  const contenidoLargo = JSON.stringify({ medicamentos: medsLargos, indicacionesGenerales: "Reposo y control. ".repeat(60) + "FIN-DE-LAS-INDICACIONES" });
  await ejecutar(`
    insert into documentos (id, "organizacionId", "pacienteId", "medicoId", tipo, contenido, "fechaEmision")
    values ('prueba-doc-largo', '${ORG}', '${PACIENTE_2}', '${MEDICO}', 'RECETA', '${contenidoLargo}', now())`);
  await pagina.goto(`${BASE_URL}/recipes/prueba-doc-largo`);
  await pagina.locator(".rx-hoja").first().waitFor({ state: "attached", timeout: 10000 });
  await pagina.emulateMedia({ media: "print" });
  const hojas = await pagina.locator(".rx-hoja").count();
  const impreso = (await pagina.locator(".rx-hojas").innerText()).replace(/\s+/g, " ");
  const firmas = await pagina.locator(".rx-hoja .rx-firma").count();
  // Ningún bloque puede salirse de su mitad: eso sería texto cortado.
  const desbordes = await pagina.evaluate(() =>
    [...document.querySelectorAll(".rx-mitad")].filter((m) => m.scrollHeight > m.clientHeight + 1).length,
  );
  await pagina.emulateMedia({ media: "screen" });
  comprobar(
    "Un récipe que no cabe sigue en otra hoja, sin cortar nada",
    hojas > 1 && desbordes === 0 && impreso.includes("Medicamento largo 4") && impreso.includes("FIN-DE-LAS-INDICACIONES"),
    JSON.stringify({ hojas, desbordes }),
  );
  comprobar("Y el récipe de cada hoja lleva firma y sello", firmas === hojas, JSON.stringify({ hojas, firmas }));
  await ejecutar(`delete from documentos where id = 'prueba-doc-largo'`);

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
