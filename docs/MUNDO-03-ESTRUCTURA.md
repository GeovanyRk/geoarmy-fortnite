# Mundo 03 — Fortnite: estructura modular (solo esqueleto)

```
mundo-03/
  index.html                 página raíz del mundo (hoy: marcador «En construcción»)
  css/mundo-03.css           estilos con prefijo propio  m3f-
  js/mundo-03.js             módulo  window.GeoArmyMundo03  (lee solo datos simulados locales)
  data/mundo-03.mock.json    datos simulados (portal.imagen_lista=false hasta tener imagen)
  assets/                    aquí irá  portal-infinito.webp
```
Páginas internas futuras: `mundo-03/<pagina>.html` (misma plantilla de `<head>` y rutas relativas `../`).

## Portal dimensional en forma de infinito (∞)
El acceso **no** es un planeta redondo. Hay un hueco reservado `#m3fPortalSlot` (2:1, bordes redondeados). Cuando llegue la imagen:
1. Guardarla como `mundo-03/assets/portal-infinito.webp` y poner `portal.imagen_lista: true` en `mundo-03.mock.json`.
2. El hueco en la **portada** (`index.html`, `.v3-world-slide-03`) NO se ha tocado: sigue como en producción.
   El cambio de portada se hará en una fase aparte, con wrapper propio de prefijo `m3f-`.

## Reglas
- Clases con prefijo `m3f-`; **nunca** editar `.v3-world-locked` / `.v3-world-planet-img` (las comparte Mundo 02/03 de producción).
- Rutas relativas o `GEOARMY_SITE_BASE`; nada de `/…` ni `geoarmy-fortnite` escrito a mano en JS.
- Sin llamadas a Supabase/VPS reales; si hace falta un backend, será un proyecto de PRUEBAS aparte (decisión posterior).
- ⚠ **Decisión pendiente (tuya):** en producción, el «Mundo 03» de la portada es hoy el planeta del **Casino bloqueado**
  (`world-03.jpg`, Fase 1 cerrada). Integrar Fortnite en ese hueco implica reemplazarlo o reubicar el Casino.
