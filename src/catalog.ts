export const categories = [
  [
    "digital",
    "Rostro masculino",
    "Estructura craneal y planos",
    "Dibuja una esfera ligera para el cráneo.|Cruza la esfera con el eje central y la línea de cejas.|Corta el plano lateral y baja la mandíbula en bloque.|Ubica ojos, nariz, boca y oreja con líneas suaves.|Perfila los rasgos y el contorno del pelo.|Agrupa el pelo en masas y repasa las líneas principales.|Raya con suavidad las cuencas, la nariz y el cuello.|Cruza el rayado en las sombras y oscurece el pelo.|Refuerza algunos trazos y deja el boceto suelto.",
  ],
  [
    "paper",
    "Rostro femenino",
    "Proporciones y ejes suaves",
    "Dibuja una esfera ligera para el cráneo.|Cruza la esfera con el eje central y la línea de cejas.|Baja las mejillas y cierra el mentón con curvas suaves.|Ubica ojos, nariz y labios con líneas ligeras.|Perfila párpados, labios y contorno del pelo.|Separa el pelo en mechones grandes y sueltos.|Raya con suavidad los párpados, la nariz y el cuello.|Oscurece el pelo siguiendo la dirección de los mechones.|Refuerza las pestañas y los labios sin borrar las guías.",
  ],
  [
    "landscape",
    "Paisajes",
    "Horizonte, perspectiva y planos",
    "Marca la línea del horizonte con un trazo ligero.|Encaja las formas grandes en figuras simples.|Traza las líneas que llevan la mirada al fondo.|Separa el primer plano, el medio y el fondo.|Sitúa los elementos principales con contornos sencillos.|Repasa los contornos con líneas sueltas e irregulares.|Raya las zonas de sombra en una misma dirección.|Sugiere las texturas cercanas con trazos cortos.|Oscurece el primer plano y deja el fondo claro.",
  ],
  [
    "botanical",
    "Flores y botánica",
    "Geometría orgánica y pétalos",
    "Encierra la flor o la planta en una forma simple.|Marca el centro y la línea del tallo.|Traza los ejes de los pétalos y las hojas.|Dibuja cada pétalo y cada hoja con óvalos ligeros.|Ondula los bordes y marca los solapes.|Perfila el contorno y añade las nervaduras principales.|Raya la base de los pétalos hacia fuera.|Oscurece los solapes y el centro cruzando el rayado.|Refuerza algunos bordes y deja otros sin cerrar.",
  ],
  [
    "hand",
    "Manos",
    "Gesto, palma y bloques de dedos",
    "Traza el gesto de la mano desde la muñeca.|Encaja la palma o el dorso en un bloque.|Marca un eje ligero para cada dedo.|Divide los dedos en falanges con cilindros simples.|Une el pulgar a la palma y redondea los nudillos.|Perfila el contorno, las uñas y los pliegues visibles.|Raya con suavidad los lados en sombra.|Oscurece los espacios entre los dedos cruzando el rayado.|Refuerza los pliegues y deja visibles las guías.",
  ],
  [
    "skull",
    "Cráneos y objetos",
    "Volumen, simetría y luz",
    "Encaja la forma principal en una esfera o una caja.|Traza el eje central siguiendo la perspectiva.|Añade los bloques secundarios, como mandíbula o asa.|Sitúa huecos y aberturas con elipses ligeras.|Perfila el contorno con trazos cortos y sueltos.|Define los bordes y los detalles principales.|Raya los planos que quedan en sombra.|Oscurece los huecos cruzando el rayado.|Refuerza algunos bordes y deja las luces en blanco.",
  ],
].map(([id, name, detail, steps]) => ({
  id,
  name,
  detail,
  steps: steps.split("|"),
}));
export type Category = (typeof categories)[number];
export const art = (c: Category, type = "photo") =>
  import.meta.env.BASE_URL + "art/" + c.id + "-" + type + ".webp";
