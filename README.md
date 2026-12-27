# Trazo Base

Dibujo paso a paso con formas y esquema. Una aplicación de Vite, React y TypeScript estricto para practicar con una referencia propia o uno de los doce ejemplos integrados.

## Ejecutar en local

Usa Node.js 24 y npm. Desde la raíz del proyecto ejecuta lo siguiente.

```sh
npm ci
npm run dev
```

Abre la dirección de Vite con la ruta `/trazo-base/`. Elige una categoría, selecciona una foto o ilustración y pulsa **Generar paso a paso**. La cámara depende del dispositivo y del navegador. La vista local no necesita claves. Para probar la caché sin conexión usa la compilación de producción en localhost o HTTPS y espera a que termine la primera carga.

```sh
npm run build
npm run preview
```

## Verificación y publicación

```sh
npx playwright install --with-deps chromium webkit
npm run lint
npx tsc --noEmit
npm test
npm run build
npx playwright test
```

Vitest comprueba las guías, el filtro, el recorte, los adaptadores sin clave y con HTTP simulado, el saldo y el margen. Playwright inicia una vista previa en el puerto 4281 y prueba Chromium de escritorio (1440 × 900), Chromium móvil (390 × 844) y WebKit táctil (1024 × 768). Si existe un ejecutable local en `.cache/webkit`, se utiliza para WebKit en entornos sin bibliotecas de sistema.

El flujo de GitHub Actions en `.github/workflows/deploy.yml` se ejecuta al subir cambios a `main`. Publica `dist/` tras superar las comprobaciones. En el repositorio de destino elige GitHub Actions como origen de Pages. La ruta predeterminada es `/trazo-base/`. Para otro nombre de repositorio define `VITE_BASE` con las dos barras en el entorno de compilación y pruebas.

Para preparar los recursos web de Capacitor ejecuta `VITE_BASE=/ npm run build`. El archivo `capacitor.config.ts` declara **Trazo Base**, `com.neptali.trazobase` y `dist`. Quedan pendientes los proyectos nativos, sus dependencias, firma y distribución.

## Arquitectura

- `src/catalog.ts` contiene seis categorías y 54 instrucciones. Las fotos y los dibujos de `public/art/` proceden del conjunto de ejemplos autorizado del proyecto de referencia. Los tipos DM Sans y Fraunces se sirven localmente.
- `src/main.tsx` coordina las pantallas, ajustes y tienda. `src/components.tsx` reúne el selector, visor, controles de comparación y diálogos.
- `src/engine.ts` encaja la imagen en un cuadrado de 900 píxeles. Dibuja guías por categoría y mezcla bordes, tonos y rayado en nueve vistas de 720 píxeles. Las guías son plantillas orientativas. No detectan la pose ni la anatomía. Para mejores resultados usa un encuadre parecido al ejemplo.
- `src/storage.ts` guarda la referencia normalizada y los nueve pasos del visor en IndexedDB. **Mis dibujos** los recupera en el mismo navegador y origen. Borrar datos del sitio o agotar la cuota afecta a la biblioteca. Los resultados del laboratorio son temporales.
- `vite.config.ts` genera un trabajador de servicio que conserva recursos estáticos para la siguiente visita. Las solicitudes externas quedan fuera de la caché.

## Proveedores y laboratorio

En **Ajustes → Comparar modelos (Lab API)** elige al menos dos opciones. Se comparten foto, categoría e instrucciones. Las solicitudes se inician en paralelo y cada resultado conserva su latencia. El deslizador sincroniza los pasos. La tabla permite comparar precios estimados por lámina.

| Proveedor                | Modelo inicial                          | Autenticación    |
| ------------------------ | --------------------------------------- | ---------------- |
| fal.ai (principal)       | `google/nano-banana-3/edit`             | Key              |
| OpenAI Images (respaldo) | `gpt-image-2.6-flare`, calidad `medium` | Bearer           |
| Google Gemini            | `gemini-nano-banana-3`                  | `x-goog-api-key` |
| Local                    | Lápiz                                   | Sin clave        |

El selector de Gemini admite un ID personalizado. En fal.ai, los modelos cuyo nombre contiene `nano-banana` reciben la foto en `image_urls`; los demás, como `fal-ai/flux-pro/kontext`, la reciben en `image_url`. Si el proveedor responde con error, se muestra el código HTTP y un fragmento del mensaje. Los adaptadores de `src/providers/` solicitan una cuadrícula 3 × 3 sin marcos sobre un fondo blanco continuo y recortan por filas. La uniformidad de las celdas depende de la respuesta. Sin clave, cada demo reutiliza el motor local y las imágenes coinciden. El tiempo de demo solo mide la ejecución local.

**Introducir una clave activa peticiones reales al generar**, tanto en el laboratorio como en el visor con ese proveedor. Pueden generar cargos y enviar la referencia fuera del dispositivo. No se han probado servicios de pago. La disponibilidad de modelos, permisos, CORS y formatos depende del proveedor. Usa claves de prueba restringidas. Por defecto desaparecen al recargar. **Recordar** las guarda en texto claro en localStorage, accesible a otras páginas del mismo origen, incluidas las del mismo dominio de github.io. **Borrar claves** limpia la memoria de la app y el almacenamiento. En producción conviene usar un servidor intermediario y mantener las credenciales fuera del navegador.

## Monedas y estimaciones

La instalación empieza con cero monedas. La tienda funciona en **Modo pruebas** con cuatro paquetes locales. `src/billing/index.ts` define `BillingAdapter`, la compra simulada y la devolución si falla la generación o el guardado. Para probarla, activa **Simular fallo de IA en demo** desde Ajustes. La IA del visor cuesta una moneda por generación, también en demo. El laboratorio y la vista local no gastan monedas.

El saldo se guarda en localStorage. Puede manipularse y no garantiza transacciones entre pestañas ni recuperación si se interrumpe el proceso. Una integración comercial requiere sustituir el adaptador, verificar recibos y llevar el saldo en un servidor.

Los importes API, cambio y valor por moneda son supuestos editables en el laboratorio. El coste en EUR es el coste USD multiplicado por el cambio. Se sugiere el mínimo entero de monedas que deja margen positivo, o cero para coste cero. El margen estimado equivale a monedas sugeridas × valor en EUR × 0,85 menos coste API en EUR. Excluye impuestos y otros gastos. La sugerencia no altera el precio fijo del visor.
