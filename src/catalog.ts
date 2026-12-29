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
  [
    "anime",
    "Anime",
    "Personajes y expresiones",
    "Dibuja un círculo y añade una barbilla corta en forma de V.|Marca el centro de la cara y una línea curva para los ojos.|Sitúa las orejas, el cuello y la inclinación de los hombros.|Divide el pelo en mechones grandes que sigan la forma de la cabeza.|Dibuja los ojos a la misma altura y deja un punto blanco en cada uno.|Afina el flequillo, la nariz, la boca y el cuello de la ropa.|Raya suavemente bajo el pelo y la barbilla para darles sombra.|Oscurece los mechones desde la raíz y deja una franja clara.|Repasa los párpados y los bordes que quieras destacar.",
    "anime",
  ],
  [
    "couple",
    "Parejas",
    "Dos personas en un retrato",
    "Sitúa las dos cabezas con óvalos y marca hacia dónde se inclina cada una.|Compara la altura de los ojos y señala los hombros de cada persona.|Traza las sonrisas y los rasgos sin perder la distancia entre las caras.|Sigue el borde del pelo y dibuja los cuellos de la ropa.|Añade los pliegues principales y perfila los ojos de ambos rostros.|Agrupa el pelo en mechones y marca dónde se juntan las figuras.|Raya con suavidad las mejillas y la parte bajo cada barbilla.|Oscurece el pelo y los pliegues donde una figura tapa a la otra.|Acentúa las miradas y conserva las luces de las sonrisas.",
    "parejas",
  ],
  [
    "car",
    "Autos",
    "Carrocería y perspectiva",
    "Encaja el auto en una caja y dibuja otra más baja para el techo.|Marca las ruedas con óvalos y compara la distancia entre sus centros.|Redondea el capó, traza los faros y ajusta la curva del techo.|Perfila los cristales, las puertas y el borde de cada rueda.|Añade los detalles de los faros, los parachoques y las llantas.|Dibuja las ranuras de la parrilla y marca dónde las ruedas tocan el suelo.|Raya los neumáticos sin cubrir el centro de las ruedas.|Sombrea los cristales y la parte baja de la carrocería.|Refuerza la sombra bajo el auto y deja brillos en el metal.",
    "autos",
  ],
  [
    "fruit",
    "Frutas y verduras",
    "Formas redondas y bodegones",
    "Rodea el conjunto con líneas suaves y sitúa cada pieza con un óvalo.|Marca el apoyo en la mesa y compara la altura de las piezas.|Sigue las curvas de cada fruta o verdura y sitúa los tallos.|Repasa los bordes de las piezas que quedan delante.|Perfila los huecos entre las piezas y los puntos en que se tocan.|Traza curvas suaves que rodeen cada forma para darle volumen.|Raya el lado opuesto a la luz con trazos ligeros.|Oscurece los huecos y extiende las sombras sobre la mesa.|Refuerza las zonas más oscuras y reserva un pequeño brillo en cada pieza.",
    "frutas",
  ],
].map(([id, name, detail, steps, reference]) => ({
  reference,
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

const artBase = import.meta.env.BASE_URL + "art/";
const legacyName = (c: Category) => (c.id === "portrait" ? "paper" : c.id);

export const art = (c: Category) =>
  artBase +
  (c.reference ? "ref-" + c.reference : legacyName(c) + "-photo") +
  ".webp";

// Los temas nuevos usan el último paso de su lámina como ilustración.
export const illustration = (c: Category, frames?: string[] | null) =>
  c.reference ? frames?.[8] : artBase + legacyName(c) + "-sketch.webp";

// La fase final de acuarela se construye por capas de agua, sin rayado a lápiz.
export function stepsFor(c: Category, style?: string) {
  if (style !== "Acuarela") return c.steps;
  return [
    ...c.steps.slice(0, 6),
    "Mezcla un poco de pintura con mucha agua y cubre las sombras más claras.",
    "Deja secar el papel y añade otra capa del mismo color en las zonas oscuras.",
    "Con el pincel casi seco, acentúa algunos bordes y deja las luces en blanco.",
  ];
}

// Frases breves para dejar libre la zona de calco, incluso en un teléfono.
const traceTips = [
  "Traza las guías sin apretar.",
  "Encaja las formas grandes.",
  "Comprueba las proporciones.",
  "Sigue el contorno con trazos suaves.",
  "Añade los rasgos principales.",
  "Afina los detalles.",
  "Sombrea con trazos ligeros.",
  "Cruza trazos en las zonas oscuras.",
  "Refuerza las sombras y reserva las luces.",
];

export function traceTip(step: number, style?: string) {
  if (style === "Acuarela" && step >= 7)
    return [
      "Empieza con el color muy diluido.",
      "Deja secar antes de añadir otra capa.",
      "Realza los bordes con el pincel casi seco.",
    ][step - 7];
  return traceTips[step - 1];
}
