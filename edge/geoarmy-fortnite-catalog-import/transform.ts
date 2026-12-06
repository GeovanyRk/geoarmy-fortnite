// GEO ARMY · Mundo 03 · Espíritus · transformador del catálogo de FN Api (https://fn-api.cc) a nuestro catálogo schema 3.
// Módulo PURO (sin Deno, sin red, sin base de datos): lo usan la función Edge del importador y las pruebas/CLI locales.
// Reglas que cumple:
//  · Conserva los identificadores estables del proveedor (en `mapping`) y los relaciona con los nuestros. Los 10 espíritus ya publicados
//    conservan sus ids («fin», «nox»…); los demás derivan su id del identificador del proveedor y NUNCA cambian (se reutiliza el mapeo previo).
//  · Un espíritu que regresa NO se duplica: pertenece a la temporada donde se publicó por primera vez (library/season del proveedor);
//    su disponibilidad actual es un dato aparte (available / upcoming / retired).
//  · NUNCA elimina: lo que desaparece de una respuesta se conserva tal cual estaba (la unión con la versión anterior es obligatoria).
//  · Si el proveedor devuelve datos incompletos o cambia el contrato, lanza ContractError y quien llama conserva la última versión válida.
//  · No publica imágenes: solo guarda las URL del proveedor como referencia en `mapping` (el cliente nunca las carga).

export class ContractError extends Error {
  code: string;
  constructor(code: string, message: string) { super(message); this.code = code; this.name = "ContractError"; }
}

export const SOURCE_ID = "fn-api";
export const PROVIDER_URL = "https://fn-api.cc/";
export const PROVIDER_TOS = "https://fn-api.cc/tos";
const CURRENT_SEASON_CODE = "Ch8S1";
const CURRENT_SEASON_ID = "infinite-s1";            // id ya publicado: no cambia nunca
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;
const RAW_ID_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,95}$/;

/** Los diez espíritus publicados antes de la importación: id de proveedor → id nuestro. */
export const LEGACY_SPIRIT_IDS: Record<string, string> = {
  Infinity: "fin", Nox: "nox", Triage: "stitchup", Motorhead: "fixem", Assassin: "dirk",
  Knight: "maddival", Bookwyrm: "specks", Burdee: "burdie", Forageable: "durrry", Commando: "cammo",
};
/** Textos verificados por el propietario (notas v44.00 de Epic recopiladas por Nerf Radar). Prevalecen sobre el texto en inglés del proveedor. */
export const LEGACY_SPIRITS: Record<string, { name: string; ability: string }> = {
  fin: { name: "Fin", ability: "Permite equipar dos objetos de rareza infinita al nivel máximo. Progresa eliminando otros Infinites y permite autoextraer." },
  nox: { name: "Nox", ability: "Reduce los tiempos de enfriamiento y recarga." },
  stitchup: { name: "Stitchup", ability: "Aumenta la curación de los consumibles." },
  fixem: { name: "Fixem", ability: "Mejora la salud y la autonomía de los vehículos." },
  dirk: { name: "Dirk", ability: "Proporciona camuflaje temporal al permanecer agachado." },
  maddival: { name: "Maddival", ability: "Genera un miniescudo burbuja al romperse el escudo." },
  specks: { name: "Specks", ability: "Comparte PE con los espíritus del inventario." },
  burdie: { name: "Burdie", ability: "Comparte parte de la curación con compañeros cercanos." },
  durrry: { name: "Durrry", ability: "Permite encontrar comida en contenedores y aumenta su curación." },
  cammo: { name: "Cammo", ability: "Proporciona munición al subir de nivel y, al máximo, con cada eliminación." },
};
export const NERFRADAR_SOURCE = {
  id: "nerfradar-fn-v44-00", label: "Nerf Radar · Notas del parche v44.00 de Fortnite Infinite", url: "https://nerfradar.com/patch/fn-v44-00", date: "2026-12-05",
  note: "Recopilación de las notas oficiales de Epic del 2026-12-05 (fuente secundaria, no es una página de Epic). Aporta los textos en español de las habilidades de los diez primeros espíritus y el efecto de la variante Infinito.",
};
const VARIANT_LABELS: Record<string, string> = { base: "Base", infinito: "Infinito", candy: "Candy", special: "Evento especial" };
const RARITY_LABELS: Record<string, string> = { common: "Común", uncommon: "Poco común", rare: "Rara", epic: "Épica", legendary: "Legendaria", mythic: "Mítica" };
const PERSONALITY_LABELS: Record<string, string> = { Adventurous: "Aventurero", Shy: "Tímido", BornLeader: "Líder nato", Energetic: "Enérgico", Bully: "Pendenciero" };
const METHOD_LABELS: Record<string, string> = { spawn: "Aparece en el mundo", starter: "Espíritu inicial", reward: "Recompensa", quest: "Misión" };
const DISCLAIMER = "Fortnite, los espíritus y sus imágenes son marcas y/o obras con copyright de Epic Games, Inc. Todos los derechos reservados por Epic. Este material no es oficial y no está respaldado por Epic. Datos del catálogo: FN Api (https://fn-api.cc), un servicio independiente, no oficial y no afiliado a Epic Games.";

// ---------------------------------------------------------------------------------------------------------------------
type Obj = Record<string, unknown>;
const isObj = (o: unknown): o is Obj => !!o && typeof o === "object" && !Array.isArray(o);
const str = (v: unknown, max = 200): string => typeof v === "string" ? v.trim().slice(0, max) : "";
const slug = (s: string): string => s.normalize("NFKD").replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase();
const dateOf = (iso: unknown): string => {
  if (typeof iso !== "string") return "";
  const d = new Date(iso); return isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};
const fail = (code: string, msg: string): never => { throw new ContractError(code, msg); };

export interface ProviderInput {
  sprites: unknown; calendar: unknown; badges?: unknown; personalities?: unknown; version?: unknown; season?: unknown;
}
export interface Prev { catalog: Obj; mapping: Obj[]; meta?: Obj }
export interface Built { catalog: Obj; mapping: Obj[]; meta: Obj; report: Obj }

/** Comprueba el contrato del proveedor. Devuelve las familias validadas; ante cualquier desviación lanza ContractError (no se guarda nada). */
export function validateProvider(input: ProviderInput, prev?: Prev | null): { families: Obj[]; calendar: Obj } {
  const sp = input.sprites;
  if (!isObj(sp) || sp.status !== 200 || !Array.isArray(sp.data)) fail("contract_sprites", "sprites: forma inesperada (status/data)");
  const data = (sp as Obj).data as unknown[];
  if (typeof (sp as Obj).count === "number" && (sp as Obj).count !== data.length) fail("incomplete_sprites", `sprites: count=${(sp as Obj).count} pero llegaron ${data.length}`);
  if (data.length === 0) fail("incomplete_sprites", "sprites: lista vacía");
  const seenF = new Set<string>(), seenV = new Set<string>(); let nVars = 0;
  data.forEach((f, i) => {
    if (!isObj(f)) return fail("contract_sprites", `sprites[${i}] no es un objeto`);
    const fid = f.id;
    if (typeof fid !== "string" || !RAW_ID_RE.test(fid)) fail("contract_sprites", `sprites[${i}].id no válido`);
    if (seenF.has(fid as string)) fail("contract_sprites", "familia duplicada: " + fid);
    seenF.add(fid as string);
    for (const k of ["name", "library", "season"]) if (!str(f[k], 120)) fail("contract_sprites", `${fid}: falta «${k}»`);
    if (!isObj(f.rarity) || !str((f.rarity as Obj).value, 40)) fail("contract_sprites", `${fid}: falta rarity.value`);
    if (typeof f.currentSeason !== "boolean") fail("contract_sprites", `${fid}: falta currentSeason (booleano)`);
    if (!Array.isArray(f.variants) || !f.variants.length) fail("incomplete_sprites", `${fid}: sin variantes`);
    (f.variants as unknown[]).forEach((v, j) => {
      if (!isObj(v)) return fail("contract_sprites", `${fid}.variants[${j}] no es un objeto`);
      const vid = v.id;
      if (typeof vid !== "string" || !RAW_ID_RE.test(vid)) fail("contract_sprites", `${fid}.variants[${j}].id no válido`);
      if (seenV.has(vid as string)) fail("contract_sprites", "variante duplicada: " + vid);
      seenV.add(vid as string); nVars++;
      if (!str(v.name, 120)) fail("contract_sprites", `${vid}: falta name`);
      if (!isObj(v.rarity) || !str((v.rarity as Obj).value, 40)) fail("contract_sprites", `${vid}: falta rarity.value`);
      for (const k of ["enabled", "currentSeason", "inVault"]) if (typeof v[k] !== "boolean") fail("contract_sprites", `${vid}: «${k}» debe ser booleano`);
    });
  });
  if (nVars > 5000) fail("contract_sprites", "más de 5000 variantes: supera el límite de filas por cuenta");
  // El catálogo del proveedor no debería encogerse: si llega mucho más pequeño que lo ya conocido es una respuesta incompleta.
  const pm = prev?.mapping ?? [];
  if (pm.length) {
    const prevFam = new Set(pm.map((m) => String(m.providerFamily)));
    if (seenF.size < Math.floor(prevFam.size * 0.9)) fail("incomplete_sprites", `familias ${seenF.size} < 90 % de las ${prevFam.size} conocidas`);
    if (nVars < Math.floor(pm.length * 0.9)) fail("incomplete_sprites", `variantes ${nVars} < 90 % de las ${pm.length} conocidas`);
  }
  const cal = input.calendar;
  if (!isObj(cal) || cal.status !== 200 || !isObj(cal.data) || !Array.isArray((cal.data as Obj).entries)) fail("contract_calendar", "calendar: forma inesperada (data.entries)");
  return { families: data as Obj[], calendar: (cal as Obj).data as Obj };
}

const seasonLabel = (code: string, released: string): string => {
  if (code === CURRENT_SEASON_CODE) return "Infinite S1";
  const m = /^Chapter (\d+) Season (\d+)$/.exec(released); if (m) return `Capítulo ${m[1]} · Temporada ${m[2]}`;
  const n = /^Chapter (\d+) Mini Season$/.exec(released); if (n) return `Capítulo ${n[1]} · Minitemporada`;
  return released || code;
};
const camelWords = (s: string): string => s.replace(/([a-z0-9])([A-Z])/g, "$1 $2");

/** Construye el catálogo y el mapeo a partir de las respuestas del proveedor y de la versión anterior (si la hay). */
export function buildCatalog(input: ProviderInput, prev: Prev | null, opts: { now: string }): Built {
  const { families, calendar } = validateProvider(input, prev);
  const now = opts.now;
  const version = isObj(input.version) && isObj((input.version as Obj).data ?? input.version) ? ((input.version as Obj).data ?? input.version) as Obj : {};
  // Fecha del catálogo = la que publica el proveedor (no «hoy»): así la huella solo cambia cuando cambian los datos.
  const today = dateOf(version.publishedAt) || str(((prev?.catalog ?? {}) as Obj).updated, 10) || now.slice(0, 10);
  const build = str(version.cleanBuild, 20) || str((prev?.meta as Obj | undefined)?.build, 20) || "desconocida";
  const prevMap = new Map<string, Obj>(); (prev?.mapping ?? []).forEach((m) => prevMap.set(String(m.providerVariant), m));
  const prevFamSpirit = new Map<string, string>(); (prev?.mapping ?? []).forEach((m) => prevFamSpirit.set(String(m.providerFamily), String(m.spirit)));
  const prevFamSeason = new Map<string, string>(); (prev?.mapping ?? []).forEach((m) => prevFamSeason.set(String(m.providerFamily), String(m.season)));
  const warnings: string[] = [];

  // --- ids de temporada y de espíritu (estables) ---
  const seasonIdOf = (f: Obj): string => prevFamSeason.get(f.id as string) ?? (f.season === CURRENT_SEASON_CODE ? CURRENT_SEASON_ID : slug(String(f.season)));
  const usedSpirit = new Map<string, string>(); // `${season}|${spirit}` -> provider family
  (prev?.mapping ?? []).forEach((m) => usedSpirit.set(`${m.season}|${m.spirit}`, String(m.providerFamily)));
  const spiritIdOf = (f: Obj, seasonId: string): string => {
    const fid = f.id as string, known = prevFamSpirit.get(fid); if (known) return known;
    let id = LEGACY_SPIRIT_IDS[fid] ?? (slug(fid).slice(0, 60) || "espiritu"); const base = id; let n = 2;
    while (usedSpirit.has(`${seasonId}|${id}`) && usedSpirit.get(`${seasonId}|${id}`) !== fid) id = `${base}-${n++}`;
    usedSpirit.set(`${seasonId}|${id}`, fid); prevFamSpirit.set(fid, id); return id;
  };
  const variantInfoOf = (f: Obj, v: Obj): { id: string; label: string } => {
    const fid = f.id as string, vid = v.id as string;
    let suffix = vid.startsWith(fid + "_") ? vid.slice(fid.length + 1) : vid;
    suffix = suffix.replace(/^(Variant|Variation)_/, "");
    if (/^\d+$/.test(suffix)) suffix = str(v.variant, 30) || suffix;
    const id = suffix === "I" ? "infinito" : (slug(suffix).slice(0, 40) || "base");
    return { id, label: (VARIANT_LABELS[id] ?? camelWords(suffix)).slice(0, 30) };
  };

  // --- estructuras de salida ---
  type Item = Obj; type Spirit = { id: string; name: string; [k: string]: unknown; variants: Item[] };
  const seasons = new Map<string, { id: string; label: string; dex: number; status: string; spirits: Map<string, Spirit>; calendar: Obj[] }>();
  const rarities = new Map<string, { id: string; label: string; color?: string }>();
  const rarityColor = (r: Obj): string | undefined => { const h = Array.isArray(r.hexColors) ? r.hexColors.map(String) : []; return [h[1], h[0]].find((c) => /^#[0-9a-fA-F]{6}$/.test(c ?? "")); };
  const variantDefs = new Map<string, { id: string; label: string; effect?: string; source?: string }>();
  const mapping: Obj[] = []; const itemByProvider = new Map<string, { season: string; spirit: string; variant: string; item: Item; family: Obj }>();
  const usedKeys = new Set<string>();
  const personalityText = (list: unknown): string => Array.isArray(list)
    ? list.map((p) => isObj(p) ? String(p.id) : "").filter(Boolean).map((id) => PERSONALITY_LABELS[id] ?? camelWords(id)).join(", ") : "";
  let stampsText = "";
  const stamps = isObj(input.badges) && Array.isArray((input.badges as Obj).data) ? ((input.badges as Obj).data as unknown[]).filter(isObj) : [];
  if (stamps.length) stampsText = stamps.map((s) => str(s.name, 60)).filter(Boolean).join(" · ");

  for (const f of families) {
    const seasonId = seasonIdOf(f), spiritId = spiritIdOf(f, seasonId);
    let s = seasons.get(seasonId);
    if (!s) { s = { id: seasonId, label: seasonLabel(String(f.season), str(f.released, 80)), dex: Number(f.dexNumber) || 0, status: "available", spirits: new Map(), calendar: [] }; seasons.set(seasonId, s); }
    s.dex = Math.max(s.dex, Number(f.dexNumber) || 0);
    const legacy = LEGACY_SPIRITS[spiritId];
    const fam = f as Obj, famRarity = str((fam.rarity as Obj).value, 40);
    if (!rarities.has(famRarity)) rarities.set(famRarity, { id: famRarity, label: RARITY_LABELS[famRarity] || str((fam.rarity as Obj).displayValue, 30) || famRarity, color: rarityColor(fam.rarity as Obj) });
    const spirit: Spirit = { id: spiritId, name: legacy?.name ?? str(fam.name, 60), variants: [] };
    spirit.rarity = famRarity;
    if (legacy) { spirit.ability = { text: legacy.ability }; spirit.source = NERFRADAR_SOURCE.id; }
    else if (str(fam.description, 500)) { spirit.ability = { text: str(fam.description, 500) }; spirit.source = SOURCE_ID; }
    else spirit.source = SOURCE_ID;
    if (f.season === CURRENT_SEASON_CODE) spirit.generation = "infinite";
    const pers = personalityText(fam.personalities); if (pers) spirit.personalities = pers;
    s.spirits.set(spiritId, spirit);

    for (const v of fam.variants as Obj[]) {
      const pv = v.id as string, old = prevMap.get(pv);
      const vinfo = variantInfoOf(f, v); let vid = old ? String(old.variant) : vinfo.id;
      if (!old) { let k = vid, n = 2; while (usedKeys.has(`${seasonId}|${spiritId}|${k}`)) k = `${vid}-${n++}`; vid = k; }
      usedKeys.add(`${seasonId}|${spiritId}|${vid}`);
      if (!variantDefs.has(vid)) variantDefs.set(vid, { id: vid, label: vid === vinfo.id ? vinfo.label : (VARIANT_LABELS[vid] ?? vid) });
      if (vid === "infinito") { const d = variantDefs.get(vid)!; d.effect = "Genera polvo de espíritu periódicamente en POI de Infinito."; d.source = NERFRADAR_SOURCE.id; }
      const act = isObj(v.activation) ? v.activation as Obj : null, vr = str((v.rarity as Obj).value, 40);
      if (!rarities.has(vr)) rarities.set(vr, { id: vr, label: RARITY_LABELS[vr] || str((v.rarity as Obj).displayValue, 30) || vr, color: rarityColor(v.rarity as Obj) });
      // disponibilidad según el proveedor: «registered/enabled/inVault/unvaulted/currentSeason» se conservan APARTE en el mapeo
      let availability: string | undefined, note = "";
      if (v.enabled === true && act?.active === true) {
        availability = "available"; const lv = dateOf(act.leavesAt); note = "Según FN Api" + (lv ? ` · sale ${lv}` : "");
      } else if (act?.comingSoon === true) {
        availability = "upcoming"; const ar = dateOf(act.arrivesAt); note = "Según FN Api" + (ar ? ` · llega ${ar}` : " · anunciado");
      } else if (v.inVault === true) { availability = "retired"; note = "En la bóveda según FN Api"; }
      const methods = isObj(v.acquisition) && Array.isArray((v.acquisition as Obj).methods) ? ((v.acquisition as Obj).methods as unknown[]).map((m) => METHOD_LABELS[String(m)] ?? String(m)) : [];
      const hint = str(fam.acquisitionHint, 200);
      const obtain = [methods.join(", "), hint].filter(Boolean).join(" · ");
      const item: Item = { variant: vid, name: str(v.name, 80), rarity: vr, source: SOURCE_ID };
      if (availability) { item.availability = availability; item.availabilityNote = note.slice(0, 200); }
      if (obtain) item.obtain = obtain.slice(0, 500);
      if (stampsText && isObj(v.acquisition) && (v.acquisition as Obj).spawnable === true) item.stamps = stampsText;
      if (str(v.description, 500) && str(v.description, 500) !== str(fam.description, 500)) item.ability = { text: str(v.description, 500) };
      spirit.variants.push(item);
      const images = isObj(v.images) ? { icon: str((v.images as Obj).icon, 300), largeIcon: str((v.images as Obj).largeIcon, 300) } : {};
      const row: Obj = {
        providerFamily: f.id, providerVariant: pv, mappingId: str(v.mappingId, 120) || pv, providerLabel: str(v.variant, 40),
        season: seasonId, spirit: spiritId, variant: vid, item: `${spiritId}-${vid}`, library: str(f.library, 80),
        flags: { enabled: v.enabled, registered: v.registered === true, inVault: v.inVault, unvaulted: v.unvaulted === true, currentSeason: v.currentSeason },
        rarity: vr, images, firstSeen: old ? old.firstSeen : build, lastSeen: build, missing: false,
      };
      mapping.push(row); itemByProvider.set(pv, { season: seasonId, spirit: spiritId, variant: vid, item, family: f });
    }
  }

  // --- calendario: solo entradas con fecha cuya variante existe en el catálogo (los marcadores provisionales «upcoming» no son catálogo) ---
  const calEntries = (calendar.entries as unknown[]).filter(isObj);
  let calUnmapped = 0, calOut = 0;
  for (const e of calEntries) {
    const hit = itemByProvider.get(String(e.id));
    if (!hit) { calUnmapped++; continue; }
    const s = seasons.get(hit.season)!;
    const prevSeason = (hit.family.fromPreviousSeason === true || e.fromPreviousSeason === true);
    const base = slug(String(e.id)).slice(0, 50);
    const ar = dateOf(e.arrivesAt), lv = dateOf(e.leavesAt);
    // A los espíritus que regresan se les marca «Regresa»; a los nuevos, «Llega»
    const returning = hit.season !== CURRENT_SEASON_ID && (hit.family.currentSeason === true || prevSeason);
    if (ar) { s.calendar.push({ id: `${base}-llega`, type: returning ? "return" : "release", date: ar, spirit: hit.spirit, variant: hit.variant, note: "Según FN Api (UTC)", source: PROVIDER_URL }); calOut++; }
    if (lv) { s.calendar.push({ id: `${base}-sale`, type: "leave", date: lv, spirit: hit.spirit, variant: hit.variant, note: "Según FN Api (UTC)", source: PROVIDER_URL }); calOut++; }
  }

  // --- unión con la versión anterior: NUNCA se elimina nada ---
  const out: Obj = {
    schema: 3, updated: today,
    legal: { disclaimer: DISCLAIMER },
    variants: [] as Obj[], rarities: [] as Obj[],
    sources: [
      { id: SOURCE_ID, label: "FN Api · catálogo de espíritus", url: PROVIDER_URL, date: today, note: "Servicio independiente, no oficial y no afiliado a Epic Games. Términos: " + PROVIDER_TOS + ". " + (version.complete === false ? "El proveedor marca el conjunto como incompleto (complete:false): no es un catálogo definitivo. " : "") + "Las fechas y la disponibilidad son las que publica el proveedor, en UTC." },
      NERFRADAR_SOURCE,
    ],
    generations: [{ id: "infinite", label: "Infinite", current: true }],
    ...(stamps.length ? { stamps: stamps.map((s) => ({ id: str(s.id, 40), label: str(s.name, 60), description: str(s.description, 200) })) } : {}),
    seasons: [] as Obj[],
  };
  const prevCat = (prev?.catalog ?? {}) as Obj;
  const mergeById = (a: unknown, b: Obj[], key = "id"): Obj[] => {
    const res = new Map<string, Obj>(); (Array.isArray(a) ? a.filter(isObj) : []).forEach((x) => res.set(String(x[key]), x));
    b.forEach((x) => res.set(String(x[key]), { ...(res.get(String(x[key])) ?? {}), ...x })); return [...res.values()];
  };
  out.variants = mergeById(prevCat.variants, [...variantDefs.values()]);
  out.rarities = mergeById(prevCat.rarities, [...rarities.values()]);
  const prevSeasons = (Array.isArray(prevCat.seasons) ? prevCat.seasons.filter(isObj) : []) as Obj[];
  const seasonOut: Obj[] = [];
  const orderedIds = [...seasons.values()].sort((a, b) => (a.id === CURRENT_SEASON_ID ? -1 : b.id === CURRENT_SEASON_ID ? 1 : b.dex - a.dex)).map((s) => s.id);
  for (const ps of prevSeasons) if (!orderedIds.includes(String(ps.id))) orderedIds.push(String(ps.id));
  for (const sid of orderedIds) {
    const ns = seasons.get(sid), ps = prevSeasons.find((x) => x.id === sid);
    const spirits = new Map<string, Obj>(); const cal = new Map<string, Obj>();
    ((ps?.spirits as Obj[] | undefined) ?? []).forEach((sp) => spirits.set(String(sp.id), sp));
    ((ps?.calendar as Obj[] | undefined) ?? []).forEach((c) => cal.set(String(c.id), c));
    if (ns) {
      for (const sp of ns.spirits.values()) {
        const before = spirits.get(sp.id); const vs = new Map<string, Obj>();
        ((before?.variants as Obj[] | undefined) ?? []).forEach((x) => vs.set(String(x.variant), x));
        sp.variants.forEach((x) => vs.set(String(x.variant), x));
        if (before && (before.variants as Obj[] | undefined)?.length) for (const x of before.variants as Obj[]) if (!sp.variants.some((y) => y.variant === x.variant)) warnings.push(`conservada ${sid}/${sp.id}/${x.variant} (ausente en la respuesta)`);
        spirits.set(sp.id, { ...sp, variants: [...vs.values()] });
      }
      ns.calendar.forEach((c) => cal.set(String(c.id), c));
    }
    const list = [...spirits.values()];
    seasonOut.push({ id: sid, label: ns?.label ?? ps?.label ?? sid, status: list.length ? "available" : "coming_soon", ...(cal.size ? { calendar: [...cal.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id))) } : {}), spirits: list });
  }
  out.seasons = seasonOut;
  // mapeo: lo que ya no llega se conserva y se marca como ausente
  for (const m of prev?.mapping ?? []) if (!itemByProvider.has(String(m.providerVariant))) { mapping.push({ ...m, missing: true }); warnings.push(`mapeo conservado ${m.providerVariant} (ausente)`); }

  const flat = (cat: Obj): string[] => (cat.seasons as Obj[]).flatMap((s) => (s.spirits as Obj[]).flatMap((sp) => (sp.variants as Obj[]).map((v) => `${s.id}|${sp.id}|${v.variant}`)));
  const keys = flat(out);
  if (new Set(keys).size !== keys.length) fail("internal_duplicate", "combinaciones duplicadas en la salida");
  if (prev) { const have = new Set(keys); for (const k of flat(prevCat)) if (!have.has(k)) fail("internal_lost_item", "la salida perdería la combinación " + k); }
  const fams = families.length, vars = families.reduce((n, f) => n + (f.variants as unknown[]).length, 0);
  const cur = families.filter((f) => f.currentSeason === true), curVars = cur.reduce((n, f) => n + (f.variants as unknown[]).length, 0);
  const enabledVars = families.flatMap((f) => f.variants as Obj[]).filter((v) => v.enabled === true);
  const meta: Obj = {
    provider: "FN Api", url: PROVIDER_URL, build, changelist: version.changelist ?? null, dataset: version.datasetBuild ?? null, gameVersion: version.gameVersion ?? null,
    complete: typeof version.complete === "boolean" ? version.complete : null, importedAt: now,
    hotfixAppliedAt: isObj(input.sprites) ? ((input.sprites as Obj).hotfixAppliedAt ?? null) : null,
    counts: { families: fams, variants: vars, currentSeasonFamilies: cur.length, currentSeasonVariants: curVars, enabledFamilies: families.filter((f) => (f.variants as Obj[]).some((v) => v.enabled === true)).length, enabledVariants: enabledVars.length },
    upcomingAnnounced: Array.isArray(calendar.upcoming) ? (calendar.upcoming as unknown[]).length : 0,
    itemCount: keys.length,
  };
  const report: Obj = { warnings, calendarEntries: calEntries.length, calendarMapped: calEntries.length - calUnmapped, calendarUnmapped: calUnmapped, calendarRows: calOut, itemCount: keys.length };
  return { catalog: out, mapping, meta, report };
}

/** Texto canónico (claves ordenadas) para huellas estables. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return "[" + v.map(canonical).join(",") + "]";
  if (isObj(v)) return "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canonical(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
export const idOk = (s: string): boolean => ID_RE.test(s);
