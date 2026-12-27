import { test, expect } from "@playwright/test";
test.beforeEach(async ({ page }) => {
  await page.goto("./");
});
test("Recorrido local y recuperación de los nueve pasos", async ({
  page,
  isMobile,
}) => {
  const cards = page.locator(".card");
  await expect(cards).toHaveCount(6);
  if (isMobile) {
    expect(
      await page.evaluate(() =>
        [...document.querySelectorAll("*")]
          .filter((el) =>
            ["fixed", "sticky"].includes(getComputedStyle(el).position),
          )
          .some((el) => {
            const a = el.getBoundingClientRect();
            return [...document.querySelectorAll(".card")].some((card) => {
              const b = card.getBoundingClientRect();
              return (
                a.bottom > b.top &&
                a.top < b.bottom &&
                a.left < b.right &&
                a.right > b.left
              );
            });
          }),
      ),
    ).toBe(false);
  }
  await page.getByText("Rostro masculino").click();
  await page.getByText("Foto de ejemplo").click();
  await page.getByText("Generar paso a paso").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await page.getByLabel("Siguiente").click();
  await expect(page.getByText("Paso 2 de 9")).toBeVisible();
  await page.getByLabel("Anterior").click();
  await page.getByRole("slider").press("End");
  await expect(page.getByText("Paso 9 de 9")).toBeVisible();
  await page.getByText("Comparar con foto").click();
  await page.getByLabel("Opacidad de la foto").press("ArrowRight");
  await expect(page.getByAltText("Foto original")).toHaveCSS("opacity", "0.51");
  await page.getByText("Vista vertical", { exact: false }).click();
  await expect(page.locator("figure")).toHaveCount(9);
  await page.reload();
  await page.getByLabel("Mis dibujos").click();
  await page.getByRole("dialog").getByText("Rostro masculino").click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
});
test("Tienda, cobro de la demo y devolución ante un fallo", async ({
  page,
}) => {
  await page.getByText("0 monedas").click();
  await expect(page.getByText("Modo pruebas")).toBeVisible();
  await expect(page.locator("dialog .option")).toHaveCount(4);
  await page.getByLabel("Cerrar").click();
  await page.getByRole("button", { name: /Manos/ }).click();
  await page.getByText("IA paso a paso").click();
  const create = page.getByText("Generar paso a paso");
  await create.click();
  await page.getByText("8 monedas", { exact: false }).first().click();
  await create.click();
  await expect(page.getByText("Paso 1 de 9")).toBeVisible();
  await expect(page.getByText("7 monedas")).toBeVisible();
  await page.getByText("Cambiar foto").click();
  await page.getByLabel("Ajustes").click();
  await page.getByText("Simular fallo", { exact: false }).click();
  await page.getByLabel("Cerrar").click();
  await create.click();
  await expect(page.getByRole("alert")).toContainText("Se devolvió 1 moneda");
  await expect(page.getByText("7 monedas")).toBeVisible();
});
test("Compara dos proveedores simulados sin llamadas externas", async ({
  page,
}) => {
  const external: string[] = [];
  await page.route("https://**", (route) => {
    external.push(route.request().url());
    return route.abort();
  });
  await page.getByLabel("Ajustes").click();
  await page.getByText("Comparar modelos (Lab API)").click();
  await page.getByLabel("Categoría").selectOption("botanical");
  await page.getByRole("checkbox", { name: /OpenAI/ }).check();
  await page.getByRole("checkbox", { name: "Local" }).uncheck();
  await page
    .getByRole("button", { name: "Comparar modelos", exact: true })
    .click();
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.getByRole("slider").press("ArrowRight");
  await expect(page.locator('.results img[alt$="paso 2"]')).toHaveCount(2);
  await expect(page.locator("tbody")).toContainText("gpt-image-2.6-flare");
  expect(external).toEqual([]);
});
test("Recarga sin conexión y genera otro ejemplo", async ({
  page,
  context,
}) => {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: /Paisajes/ }).click();
  await page.getByText("Generar paso a paso").click();
  await expect(page.getByText("Marca la altura del horizonte.")).toBeVisible();
});
