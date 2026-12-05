# Vista anticipada OWNER — Mundo 03

Base integrada: `6fc6f2d22364e0f726056c993c6a388d38b98f90` (V2 + progreso). Portada de producción base: `9aa796cff5ea3c5ae9640803757fa9127cde403b`. No se modifica main ni Supabase al preparar estos archivos. El catálogo queda vacío, las métricas son guiones y las acciones de vincular/guardar/sincronizar no están disponibles. No se simulan cuentas, cifras ni temporadas registradas. La UI reutiliza las páginas y CSS aprobados. El encabezado muestra OWNER, no una sesión falsa; el acceso se verifica en el servidor.

## Construcción

En un clon de esta rama y un checkout independiente de producción fijado a la revisión indicada:

```sh
node tools/owner-preview/build.cjs /ruta/checkout-produccion /ruta/nueva/preview
```

El constructor genera una lista exacta de ficheros y sus SHA-256. No incluye mocks, administrador, SQL, configuración de Supabase, credenciales o scripts compartidos de cuenta. No subir la salida a GitHub Pages. Servirla exclusivamente con server.cjs.

## Instalación en el VPS (operación aparte)

- Comprobar puerto loopback 3402, Caddy y recursos. Crear un servicio aislado, no reiniciar otros. Variables administrativas GA_PREVIEW_ROOT, GA_PREVIEW_PORT, GA_SUPABASE_URL y GA_SUPABASE_PUBLIC_KEY (la clave pública existente, nunca service_role) y GA_PREVIEW_READY_FILE (ruta de una señal de aprobación del despliegue, inicialmente inexistente). Usar systemd con entorno protegido y usuario sin privilegios. Caddy debe preservar el prefijo completo /fortnite-preview/ de geoarmy.duckdns.org al proxy local; no crear rutas estáticas que esquiven la autorización. No registrar cuerpos ni Authorization ni cookies; deshabilitar caché/CDN de la ruta.
- El servidor comprueba la RPC existente ga_is_my_owner_v1 con el JWT de sesión de GEO ARMY y acepta solo respuesta booleana true. Cookies de vista anticipada en memoria (5 minutos máximo, Secure, HttpOnly, SameSite=Lax); cada solicitud protegida vuelve a validar OWNER. El JWT no se pone en URLs ni se guarda en disco. El acceso falla cerrado ante error. Cerrar la pestaña no revoca el JWT de Supabase; el límite temporal y las comprobaciones de rol reducen esa ventana. No se concede permiso por etiqueta del perfil ni por el nombre.
- Probar sin sesión, cuenta ordinaria, OWNER, caducidad, rechazo de acceso directo y recursos, cierre de vista, error de RPC. Confirmar que el origen actual del portal coincide exactamente con https://geoarmy.tv. El health es público, sin datos de cuenta. Probar los cinco HTML y assets, móvil y escritorio, y comprobar ausencia de escrituras reales. No crear el fichero GA_PREVIEW_READY_FILE hasta que la ruta protegida esté verificada, incluido el acceso real OWNER y el rechazo de una cuenta ordinaria. Si hay que bloquear nuevas entradas desde la portada, retirar ese fichero; para cerrar también las sesiones de preview existentes, detener solo este servicio. La ausencia del fichero no impide las pruebas controladas del servidor.
- Para volver atrás, quitar el acceso de la portada y detener solo el servicio de preview; no hay datos persistentes que migrar.

## Portada

portal-entry.js es el script para producción. Comprueba la sesión, RPC OWNER y health antes de mostrar el botón; repite la autorización al pulsarlo. El POST entrega el JWT a la ruta protegida mediante HTTPS, no por query string. La autorización efectiva siempre es del servidor. El portal común sigue sin enlace para otros usuarios. El TEST público original ya es accesible por URL; no confundir esta vista protegida con hacer privado ese repositorio o sus páginas de prueba.

El constructor protege también la inicialización de Espíritus cuando no existe adaptador: no intenta renderizar antes de cargar el catálogo. La corrección es exclusiva de la copia de vista previa, sin modificar el controlador de V2 en main.
