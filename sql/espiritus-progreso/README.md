# Espíritus — migración Supabase (PROPUESTA, solo para revisión)

**No está aplicada en ningún Supabase.** No usar contra producción sin aprobación del propietario. Diseño completo en `../../docs/ESPIRITUS-PROGRESO.md`.

| Archivo | Qué es |
|---|---|
| `001_espiritus_progreso.sql` | Tablas `spirit_collection_items` y `spirit_collection_log`, RLS, RPC `spirit_collection_get` / `spirit_collection_save` |
| `001_espiritus_progreso.rollback.sql` | Reversión (borra los datos de usuarios de estas tablas) |
| `test/00_supabase_stub.sql` | Imita `auth.users`, `auth.uid()` y los roles de Supabase en una base local **desechable** |
| `test/01_tests.sql` | 68 pruebas (RLS, privilegios, aislamiento, conflictos, idempotencia, huérfanas, validación, límites) |
| `test/02_concurrency.sh` | Dos guardados simultáneos: uno se aplica y el otro recibe conflicto |
| `test/03_parity.js` | Paridad del simulador del navegador con el SQL real (operaciones aleatorias con semilla) |
| `run-tests.sh` | Lo ejecuta todo en una base temporal y la elimina |

```
# Postgres local desechable (nunca Supabase):
PGHOST=/tmp PGPORT=54329 PGUSER=postgres ./run-tests.sh
```
Resultado esperado: «68 pruebas SQL OK», «concurrencia OK», «paridad: … diferencias: 0», «reversión OK».

Para aplicarla algún día: primero en una rama/proyecto de pruebas de Supabase, revisar con `get_advisors` (seguridad) y las políticas RLS, y solo después en producción, a mano, por el propietario.
