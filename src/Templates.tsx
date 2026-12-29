import type { TraceSource } from "./tracing";
import { useState } from "react";
import { Heart } from "lucide-react";
import { art, categories, type Category } from "./catalog";
import { usePracticeSheets } from "./practice";

const favoritesKey = "trazo.favoritos";
export function useFavorites() {
  const [ids, setIds] = useState<string[]>(() => {
    try {
      const value = JSON.parse(localStorage.getItem(favoritesKey) || "[]");
      if (Array.isArray(value))
        return value.filter((id) => typeof id === "string");
    } catch {
      // Si los datos se dañaron, empieza con una lista vacía.
    }
    return [];
  });
  function toggle(id: string) {
    const next = ids.includes(id)
      ? ids.filter((item) => item !== id)
      : [...ids, id];
    setIds(next);
    try {
      localStorage.setItem(favoritesKey, JSON.stringify(next));
    } catch {
      // Mantén la selección durante la sesión si el navegador no puede guardarla.
    }
  }
  return { ids, toggle };
}
export type Favorites = ReturnType<typeof useFavorites>;

export function Templates({
  items = categories,
  photos = false,
  favorites,
  choose,
}: {
  items?: Category[];
  photos?: boolean;
  favorites: Favorites;
  choose: (source: TraceSource) => void;
}) {
  const { frames, retry } = usePracticeSheets();
  return items.map((c) => {
    const steps = frames[c.id];
    const src = photos ? art(c) : steps?.[8];
    const failed = !photos && steps === null;
    const favorite = favorites.ids.includes(c.id);
    return (
      <div className={"template " + c.id} key={c.id}>
        <button
          className="template-open"
          aria-label={(failed ? "Reintentar carga de " : "Calcar ") + c.name}
          disabled={!src && !failed}
          onClick={() =>
            src
              ? choose(
                  !photos && steps
                    ? {
                        frames: steps,
                        step: 9,
                        id: "plantilla-" + c.id,
                        template: true,
                      }
                    : { frames: [src], step: 1, id: "foto-" + c.id },
                )
              : retry()
          }
        >
          <div className="art">
            {src && (
              <img
                className={photos ? "template-photo" : "sketch"}
                src={src}
                alt=""
              />
            )}
          </div>
          <span>
            {failed && "Reintentar · "}
            {c.name}
          </span>
        </button>
        <button
          className="favorite"
          aria-label={"Favorito · " + c.name}
          aria-pressed={favorite}
          onClick={() => favorites.toggle(c.id)}
        >
          <Heart fill={favorite ? "currentColor" : "none"} />
        </button>
      </div>
    );
  });
}
