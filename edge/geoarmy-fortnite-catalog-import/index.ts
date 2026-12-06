// GEO ARMY · Mundo 03 · Espíritus · importador del catálogo desde FN Api (https://fn-api.cc). Función Edge `geoarmy-fortnite-catalog-import`.
// Se ejecuta en el SERVIDOR: los visitantes nunca consultan al proveedor; la web lee el catálogo ya guardado (public.spirit_catalog_v1).
//  · Quién puede lanzarlo: la cuenta OWNER (con su sesión) o la tarea programada de la base de datos, que envía la clave de importación guardada en Vault
//    (se comprueba con spirit_catalog_import_key_ok_v1; no hay secretos en el código). verify_jwt activo.
//  · Límites: 4 peticiones secuenciales por importación, como máximo una importación cada 15 minutos (cerrojo en la base de datos), respeta
//    Retry-After (una sola espera de hasta 20 s) y se identifica con User-Agent. Sin rotación de IP ni cabeceras falsas.
//  · Seguridad de los datos: si el proveedor falla, devuelve datos incompletos o cambia el contrato, NO se guarda nada y queda la última versión
//    válida; la importación solo se registra. Lo que desaparece de una respuesta nunca se elimina (la fusión y la base lo impiden).
import { buildCatalog, canonical, ContractError } from "./transform.ts";

const ORIGIN = "https://geoarmy.tv";
const API = "https://prod.fn-api.cc/v1";
const UA = "GEOARMY-catalog-importer/1.0 (+https://geoarmy.tv)";
const MIN_INTERVAL_SECONDS = 900;
const headers = {
  "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-import-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS", "Vary": "Origin", "Cache-Control": "no-store, private, max-age=0",
  "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow",
};
const reply = (data: unknown, status = 200, extra: Record<string, string> = {}) => new Response(JSON.stringify(data), { status, headers: { ...headers, ...extra } });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const same = (a: string, b: string): boolean => { if (a.length !== b.length || !a) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const sha256 = async (s: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

class ProviderError extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }

/** GET con una sola reintentona si el proveedor responde 429 con un Retry-After razonable. */
async function providerGet(path: string): Promise<unknown> {
  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try { res = await fetch(API + path, { headers: { "User-Agent": UA, "Accept": "application/json" }, signal: AbortSignal.timeout(25000) }); }
    catch { throw new ProviderError("provider_unreachable", `${path}: sin respuesta del proveedor`); }
    if (res.status === 429) {
      const wait = Number(res.headers.get("retry-after"));
      if (attempt === 0 && Number.isFinite(wait) && wait > 0 && wait <= 20) { await res.body?.cancel(); await sleep(wait * 1000); continue; }
      throw new ProviderError("provider_rate_limited", `${path}: 429 (Retry-After ${res.headers.get("retry-after") ?? "?"})`);
    }
    if (!res.ok) throw new ProviderError("provider_http_" + res.status, `${path}: HTTP ${res.status}`);
    try { return await res.json(); } catch { throw new ProviderError("provider_not_json", `${path}: respuesta que no es JSON`); }
  }
  throw new ProviderError("provider_rate_limited", path + ": 429");
}

Deno.serve(async (req: Request) => {
  if (req.headers.get("origin") && req.headers.get("origin") !== ORIGIN) return reply({ error: "forbidden" }, 403);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  const base = Deno.env.get("SUPABASE_URL"), anon = Deno.env.get("SUPABASE_ANON_KEY"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !anon || !service) return reply({ error: "unavailable" }, 503);

  const rpc = async (name: string, args: unknown) => {
    const r = await fetch(base + "/rest/v1/rpc/" + name, { method: "POST", headers: { authorization: "Bearer " + service, apikey: service, "Content-Type": "application/json" }, body: JSON.stringify(args), signal: AbortSignal.timeout(30000) });
    const text = await r.text();
    if (!r.ok) throw new Error(`rpc ${name}: ${r.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  };

  // --- quién llama: la tarea programada (clave de importación de Vault) u OWNER con su sesión ---
  const importKey = req.headers.get("x-import-key") ?? "";
  let allowed = false;
  if (importKey) {
    if (importKey.length < 24 || importKey.length > 200) return reply({ error: "unauthorized" }, 401);
    try { allowed = (await rpc("spirit_catalog_import_key_ok_v1", { p_key: importKey })) === true; } catch { return reply({ error: "unavailable" }, 503); }
    if (!allowed) return reply({ error: "unauthorized" }, 401);
  } else {
    const token = req.headers.get("authorization") ?? "";
    if (!/^Bearer [^\s]+$/.test(token)) return reply({ error: "unauthorized" }, 401);
    try {
      const h = { authorization: token, apikey: anon };
      const u = await fetch(base + "/auth/v1/user", { headers: h, signal: AbortSignal.timeout(7000) });
      if (!u.ok) return reply({ error: "unauthorized" }, 401);
      const r = await fetch(base + "/rest/v1/rpc/ga_is_my_owner_v1", { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: "{}", signal: AbortSignal.timeout(7000) });
      allowed = r.ok && (await r.json()) === true;
    } catch { return reply({ error: "unavailable" }, 503); }
  }
  if (!allowed) return reply({ error: "forbidden" }, 403);

  let logId: number | null = null;
  try {
    const begin = await rpc("spirit_catalog_import_begin_v1", { p_min_interval_seconds: MIN_INTERVAL_SECONDS });
    if (!begin?.ok) return reply({ error: begin?.reason ?? "busy", retry_after: begin?.retry_after ?? null }, 429, begin?.retry_after ? { "Retry-After": String(begin.retry_after) } : {});
    logId = begin.log_id as number;
    const prev = begin.previous ? { catalog: begin.previous.catalog, mapping: begin.previous.mapping, meta: begin.previous.meta } : null;
    try {
      // Solo las respuestas imprescindibles, una detrás de otra (4 peticiones).
      const sprites = await providerGet("/sprites");
      const calendar = await providerGet("/sprites/calendar");
      const badges = await providerGet("/sprites/badges");
      const version = await providerGet("/version");
      const built = buildCatalog({ sprites, calendar, badges, version }, prev, { now: new Date().toISOString() });
      const sha = await sha256(canonical({ catalog: built.catalog, mapping: built.mapping }));
      const stored = await rpc("spirit_catalog_store_v1", { p_log_id: logId, p_catalog: built.catalog, p_mapping: built.mapping, p_meta: built.meta, p_sha256: sha });
      return reply({ ok: true, ...stored, counts: (built.meta as Record<string, unknown>).counts, warnings: (built.report as Record<string, unknown>).warnings, calendar: { entries: built.report.calendarEntries, mapped: built.report.calendarMapped, unmapped: built.report.calendarUnmapped } });
    } catch (e) {
      // El proveedor falló o los datos no cumplen el contrato: se registra y se CONSERVA la última versión válida.
      const code = e instanceof ContractError || e instanceof ProviderError ? e.code : "import_failed";
      const status = e instanceof ContractError ? "rejected" : "error";
      await rpc("spirit_catalog_import_fail_v1", { p_log_id: logId, p_status: status, p_detail: { code, message: String((e as Error).message).slice(0, 300) } }).catch(() => {});
      return reply({ ok: false, error: code, kept_last_valid: true }, e instanceof ProviderError ? 502 : 422);
    }
  } catch (e) {
    if (logId !== null) await rpc("spirit_catalog_import_fail_v1", { p_log_id: logId, p_status: "error", p_detail: { code: "internal", message: String((e as Error).message).slice(0, 300) } }).catch(() => {});
    return reply({ ok: false, error: "unavailable", kept_last_valid: true }, 503);
  }
});
