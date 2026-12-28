import { openDB } from "idb";
export type Drawing = {
  id: number;
  cat: string;
  photo: string;
  frames: string[];
  source: string;
  style?: string;
};
const db = openDB("trazo-base", 1, {
  upgrade(db) {
    db.createObjectStore("dibujos", { keyPath: "id" });
  },
});
export async function save(d: Drawing) {
  await (await db).put("dibujos", d);
}
export async function all(): Promise<Drawing[]> {
  return (await db).getAll("dibujos").then((items) => items.reverse());
}
export async function removeDrawing(id: number) {
  await (await db).delete("dibujos", id);
}
