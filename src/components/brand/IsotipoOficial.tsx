/**
 * Isotipo OFICIAL de Conxulty: la X de cuatro trazos con degradado.
 *
 * Copiado tal cual del Directorio (vitalud/site/src/lib/components/
 * LogoConxulty.svelte), que a su vez es fiel al SVG de Figma — mismas
 * coordenadas, mismos colores. No inventar proporciones acá: si cambia el
 * logo, cambia en los dos lados.
 *
 * `idBase` porque los degradados SVG se referencian por id y dos isotipos
 * en la misma página con el mismo id se pisan (el récipe imprime dos).
 */
export function IsotipoOficial({ size = 16, idBase = "cx" }: { size?: number; idBase?: string }) {
  const id = (letra: string) => `${idBase}-${letra}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="8 12 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M11 15C16.2 18.1 18.5 23.4 24 28" stroke={`url(#${id("a")})`} strokeWidth="7" strokeLinecap="round" />
      <path d="M45 15C39.8 18.1 37.5 23.4 32 28" stroke={`url(#${id("b")})`} strokeWidth="7" strokeLinecap="round" />
      <path d="M11 49C16.2 45.9 18.5 40.6 24 36" stroke={`url(#${id("c")})`} strokeWidth="7" strokeLinecap="round" />
      <path d="M45 49C39.8 45.9 37.5 40.6 32 36" stroke={`url(#${id("d")})`} strokeWidth="7" strokeLinecap="round" />
      <defs>
        <linearGradient id={id("a")} x1="10" y1="14" x2="25" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#49D3F5" />
          <stop offset="1" stopColor="#3896F1" />
        </linearGradient>
        <linearGradient id={id("b")} x1="46" y1="14" x2="31" y2="29" gradientUnits="userSpaceOnUse">
          <stop stopColor="#4F72F2" />
          <stop offset="1" stopColor="#5868EE" />
        </linearGradient>
        <linearGradient id={id("c")} x1="10" y1="50" x2="25" y2="35" gradientUnits="userSpaceOnUse">
          <stop stopColor="#467DEB" />
          <stop offset="1" stopColor="#5C63EC" />
        </linearGradient>
        <linearGradient id={id("d")} x1="31" y1="35" x2="46" y2="50" gradientUnits="userSpaceOnUse">
          <stop stopColor="#655BE9" />
          <stop offset="1" stopColor="#7950DF" />
        </linearGradient>
      </defs>
    </svg>
  );
}
