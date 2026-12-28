export const categories = [
  [
    "portrait",
    "Rostros",
    "Retratos y expresiones",
    "Dibuja un óvalo suave con la inclinación de la cabeza.|Traza una curva por el centro de la cara y otra a la altura de los ojos.|Marca con líneas ligeras la mandíbula y la altura de la nariz y la boca.|Sigue el contorno de la cara desde la frente al mentón.|Dibuja los ojos, las cejas, la nariz y la boca que veas.|Ajusta los rasgos para captar la expresión y completa la silueta.|Raya suavemente las zonas de la cara que reciben menos luz.|Cruza algunos trazos donde veas sombras más profundas.|Refuerza la mirada con unos pocos trazos y deja las luces en blanco.",
  ],
  [
    "hand",
    "Partes del cuerpo",
    "Manos, ojos y anatomía",
    "Traza una línea suave que siga la dirección de la forma.|Rodea las partes grandes con óvalos o cajas ligeras.|Marca dónde se unen las formas y compara sus tamaños.|Sigue la silueta con líneas cortas y suaves.|Une las curvas y señala los pliegues que veas.|Perfila los detalles principales con la punta del lápiz.|Raya suavemente las zonas que quedan en sombra.|Cruza algunas líneas donde las formas se superponen.|Acentúa unos pocos bordes y deja visibles las guías.",
  ],
  [
    "animal",
    "Animales",
    "Mascotas y fauna",
    "Traza una línea suave que siga la postura del animal.|Usa óvalos ligeros para situar las formas más grandes.|Añade formas simples para las partes pequeñas y marca su dirección.|Une las formas siguiendo la silueta del animal.|Dibuja con líneas finas los rasgos que distinguen al animal.|Ajusta el contorno y añade los detalles que dan expresión.|Raya suavemente las zonas en sombra siguiendo las curvas.|Sugiere la textura con trazos cortos en distintas direcciones.|Refuerza las sombras más oscuras y deja sueltos algunos bordes.",
  ],
  [
    "landscape",
    "Paisajes",
    "Montañas, calles y naturaleza",
    "Marca la línea del horizonte con un trazo ligero.|Encaja las formas grandes en figuras simples.|Traza las líneas que llevan la mirada al fondo.|Separa con líneas lo que está cerca de lo que está lejos.|Dibuja los elementos principales con contornos sencillos.|Repasa los contornos con líneas sueltas e irregulares.|Raya las zonas de sombra en una misma dirección.|Sugiere las texturas cercanas con trazos cortos.|Oscurece el primer plano y deja el fondo claro.",
  ],
  [
    "botanical",
    "Flores y plantas",
    "Botánica y hojas",
    "Rodea la planta o la flor con una forma simple.|Marca con suavidad el centro y la dirección de crecimiento.|Sitúa las partes más grandes con óvalos ligeros.|Sigue las curvas exteriores de cada forma.|Dibuja los bordes que pasan por delante de otros.|Añade las líneas interiores más visibles.|Raya suavemente desde la base de cada forma.|Cruza algunos trazos donde una parte tapa a otra.|Refuerza unos pocos bordes y deja otros sin cerrar.",
  ],
  [
    "skull",
    "Objetos",
    "Cráneos, tazas y formas cotidianas",
    "Encaja el objeto en una esfera o una caja ligera.|Traza una línea central que siga su inclinación.|Añade las partes más pequeñas con formas simples.|Dibuja los bordes y las curvas que veas.|Une los contornos con trazos cortos y sueltos.|Define las líneas interiores y los detalles principales.|Raya las caras que quedan en sombra.|Cruza el rayado en las zonas más oscuras.|Refuerza algunos bordes y deja las luces en blanco.",
  ],
].map(([id, name, detail, steps]) => ({
  id,
  name,
  detail,
  steps: steps.split("|"),
}));
export type Category = (typeof categories)[number];

// Compatibilidad de lectura con los dos retratos guardados en la versión 1.
export function categoryFor(id: string) {
  const current = id === "digital" || id === "paper" ? "portrait" : id;
  return categories.find((c) => c.id === current) ?? categories[0];
}

export const art = (c: Category, type = "photo") =>
  import.meta.env.BASE_URL +
  "art/" +
  (c.id === "portrait" ? "paper" : c.id) +
  "-" +
  type +
  ".webp";
