// ===== Config del ENTORNO DE PRUEBAS «TEST — FORTNITE» (repo geoarmy-fortnite) =====
// Este archivo REEMPLAZA al de producción. No contiene la URL ni la llave de Supabase de producción:
// los hosts «.invalid» jamás resuelven, así que aunque algo se saltara js/fortnite-test/env.js no hay red real.
// Cuando exista un proyecto Supabase de PRUEBAS (distinto del de producción) se pondrá aquí y se quitará el mock.
window.GEOARMY_SUPABASE_URL = 'https://supabase-disabled.invalid';
window.GEOARMY_SUPABASE_ANON_KEY = 'TEST-ENV-NO-KEY';

// Carpeta base de ESTE despliegue (con barra final): https://geoarmy.tv/geoarmy-fortnite/
// ⚠ NO copiar este valor a producción: en GeovanyRk.github.io debe seguir siendo '/'.
window.GEOARMY_SITE_BASE = '/geoarmy-fortnite/';

// Todo lo que habla con servicios reales queda APAGADO en el entorno de pruebas.
window.GEOARMY_PROFILE_SYNC_ENABLED = false;
window.GEOARMY_COSMETICS_ENABLED = false;
window.GEOARMY_COSMETICS_SIMULATION = false;
window.GEOARMY_COSMETICS_REV = 3;
window.GEOARMY_PLUS_DAILY_ENABLED = false;
window.GEOARMY_PLUS_PAGE_ENABLED = false;
