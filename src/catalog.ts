export const categories = [
  [
    "digital",
    "Rostro masculino",
    "Estructura craneal y planos",
    "Encaja el cráneo en una esfera.|Curva el eje hacia la mirada.|Traza la línea de las cejas.|Corta el plano lateral y baja la mandíbula.|Ubica nariz, boca y oreja.|Perfila los ojos y los labios.|Agrupa los rizos en masas.|Oscurece las cuencas y el cuello.|Ajusta los brillos y los bordes.",
  ],
  [
    "paper",
    "Rostro femenino",
    "Proporciones y ejes suaves",
    "Dibuja un óvalo ligero.|Inclina el eje central del rostro.|Sitúa los ojos en la línea transversal.|Afina el mentón con curvas suaves.|Mide la distancia entre nariz y labios.|Dibuja párpados y comisuras.|Separa el cabello en mechones.|Suaviza la sombra de las mejillas.|Recupera los puntos de luz.",
  ],
  [
    "landscape",
    "Paisajes",
    "Horizonte, perspectiva y planos",
    "Marca la altura del horizonte.|Encaja las cumbres en triángulos.|Haz converger el camino al fondo.|Separa las laderas en planos.|Sitúa los árboles y la cabaña.|Recorta las crestas con líneas rotas.|Da textura al prado y los pinos.|Refuerza el contraste del primer plano.|Aclara la distancia y remata las luces.",
  ],
  [
    "botanical",
    "Flores y botánica",
    "Geometría orgánica y pétalos",
    "Encierra la flor en un círculo.|Sitúa el disco central y el tallo.|Distribuye los ejes de los pétalos.|Rodea cada eje con un óvalo.|Ondula los bordes de los pétalos.|Perfila las hojas y los solapes.|Traza nervaduras desde el centro.|Sombrea la base de cada pétalo.|Puntea el centro y reserva los reflejos.",
  ],
  [
    "hand",
    "Manos",
    "Gesto, palma y bloques de dedos",
    "Traza el gesto desde la muñeca.|Encaja la palma en un bloque.|Abre en abanico los ejes de los dedos.|Divide los dedos en falanges.|Une el pulgar a la base de la palma.|Redondea las yemas y los nudillos.|Añade los pliegues principales.|Sombrea los espacios entre dedos.|Matiza el volumen de la palma.",
  ],
  [
    "skull",
    "Cráneos y objetos",
    "Volumen, simetría y luz",
    "Resume la bóveda en una esfera.|Traza el eje de simetría en perspectiva.|Delimita el bloque de la mandíbula.|Encaja las órbitas en dos elipses.|Abre la forma triangular de la nariz.|Define pómulos y arco dental.|Separa dientes y planos de hueso.|Profundiza las cavidades en sombra.|Afina los reflejos de la bóveda.",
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
