// Partage des données DWG/DXF entre géomètres-experts (table donnees_experts + stockage « donnees-experts »).
// La lecture des dessins réutilise le lecteur de l'outil interne (/controle/dt : dt-core + LibreDWG en WebAssembly).
import { supabase } from "./supabase";

export const BUCKET = "donnees-experts";
export const TAILLE_MAX = 50 * 1024 * 1024;
export type Donnee = {
  id: string; titre: string; expert_nom: string; expert_cabinet: string; date_maj: string; localite: string; description: string;
  fichier_nom: string; chemin: string; taille: number; format: string; systeme: string; emprise: number[] | null; nb_entites: number | null;
  calques: string[]; depose_par: string; depose_par_nom: string; depose_le: string; nb_telechargements: number;
};
export type Dessin = { polys: { l: string; pts: [number, number][]; closed: boolean }[]; circles: { l: string; x: number; y: number; r: number }[]; texts: { l: string; x: number; y: number; s: string; h: number }[]; layers: Record<string, { color: number }> };

type Core = { parseDXF: (b: ArrayBuffer) => Dessin; fromLibreDwg: (db: unknown) => Dessin; robustExtents: (m: Dessin) => number[] };
let core: Promise<Core> | null = null;
let libre: Promise<{ lib: { dwg_read_data: (u: Uint8Array, t: unknown) => unknown; convert: (d: unknown) => unknown; dwg_free: (d: unknown) => void }; T: { DWG: unknown } }> | null = null;
const imp = (u: string) => import(/* @vite-ignore */ new URL(u, location.origin).href);

export async function lireDessin(buf: ArrayBuffer, nom: string, etat?: (m: string) => void): Promise<Dessin> {
  core ??= imp("/controle/dt/dt-core.js?v=5") as Promise<Core>;
  const D = await core;
  const tete = new TextDecoder("latin1").decode(new Uint8Array(buf.slice(0, 6)));
  if (/\.dwg$/i.test(nom) || /^AC10\d\d/.test(tete)) {
    if (!libre) { etat?.("Chargement du lecteur DWG (8 Mo, une seule fois)…"); libre = imp("/controle/dt/vendor/libredwg/dist/libredwg-web.js").then(async m => ({ lib: await m.LibreDwg.create(new URL("/controle/dt/vendor/libredwg/wasm", location.origin).href), T: m.Dwg_File_Type })); }
    const L = await libre; etat?.("Lecture du DWG…");
    const data = L.lib.dwg_read_data(new Uint8Array(buf), L.T.DWG);
    if (!data) throw new Error("DWG illisible. Enregistrez le plan en DXF (ou DWG 2018) depuis AutoCAD puis réessayez.");
    const db = L.lib.convert(data); try { L.lib.dwg_free(data); } catch { /* rien */ }
    return D.fromLibreDwg(db);
  }
  return D.parseDXF(buf);
}

export async function resume(M: Dessin) {
  const D = await core!;
  const ex = D.robustExtents(M).map(v => Math.round(v * 100) / 100);
  const calques = Object.keys(M.layers).filter(l => M.polys.some(p => p.l === l) || M.texts.some(t => t.l === l) || M.circles.some(c => c.l === l));
  const cx = (ex[0] + ex[2]) / 2, cy = (ex[1] + ex[3]) / 2;
  const utm = cx > 150000 && cx < 850000 && cy > 400000 && cy < 1250000; // Côte d'Ivoire en UTM nord (zones 29 / 30)
  return { emprise: ex, nb: M.polys.length + M.circles.length + M.texts.length, calques, systemeProbable: utm ? "EPSG:32630" : "LOCAL" };
}

export async function lister() {
  const r = await supabase.from("donnees_experts").select("*").order("depose_le", { ascending: false });
  if (r.error) throw new Error(/does not exist|schema cache/i.test(r.error.message) ? "Le partage des données n'est pas encore activé en base." : r.error.message);
  return r.data as Donnee[];
}

const propre = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);

export async function deposer(f: File, fiche: Omit<Donnee, "id" | "chemin" | "taille" | "format" | "fichier_nom" | "depose_par" | "depose_le" | "nb_telechargements">) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Session expirée : reconnectez-vous.");
  if (f.size > TAILLE_MAX) throw new Error("Fichier trop lourd (50 Mo au maximum). Purgez le dessin (PURGE, -OVERKILL) ou déposez-le en ZIP de DXF.");
  const chemin = `${u.user.id}/${crypto.randomUUID()}-${propre(f.name)}`;
  const up = await supabase.storage.from(BUCKET).upload(chemin, f, { contentType: "application/octet-stream", upsert: false });
  if (up.error) throw new Error("Envoi du fichier refusé : " + up.error.message);
  const r = await supabase.from("donnees_experts").insert({ ...fiche, chemin, fichier_nom: f.name, taille: f.size, format: f.name.split(".").pop()!.toUpperCase() }).select().single();
  if (r.error) { await supabase.storage.from(BUCKET).remove([chemin]); throw new Error(r.error.message); }
  return r.data as Donnee;
}

export async function telecharger(d: Donnee) {
  const r = await supabase.storage.from(BUCKET).createSignedUrl(d.chemin, 120, { download: d.fichier_nom });
  if (r.error) throw new Error(r.error.message);
  await supabase.rpc("donnee_telechargee", { p_id: d.id });
  const a = document.createElement("a"); a.href = r.data.signedUrl; a.download = d.fichier_nom; document.body.appendChild(a); a.click(); a.remove();
}

export async function contenu(d: Donnee) {
  const r = await supabase.storage.from(BUCKET).download(d.chemin);
  if (r.error) throw new Error(r.error.message);
  return await r.data.arrayBuffer();
}

export async function supprimer(d: Donnee) {
  const r = await supabase.from("donnees_experts").delete().eq("id", d.id).select("id");
  if (r.error) throw new Error(r.error.message);
  if (!r.data?.length) throw new Error("Seul le déposant ou un administrateur peut supprimer cette donnée.");
  await supabase.storage.from(BUCKET).remove([d.chemin]);
}

export async function modifierFiche(d: Donnee, champs: Partial<Pick<Donnee, "titre" | "expert_nom" | "expert_cabinet" | "date_maj" | "localite" | "description" | "systeme">>) {
  const r = await supabase.from("donnees_experts").update(champs).eq("id", d.id).select("id");
  if (r.error) throw new Error(r.error.message);
  if (!r.data?.length) throw new Error("Seul le déposant ou un administrateur peut modifier cette fiche.");
}

/** Nouvelle version du fichier par son déposant : l'ancien fichier est remplacé, la date de mise à jour est obligatoire. */
export async function remplacer(d: Donnee, f: File, champs: Pick<Donnee, "date_maj" | "emprise" | "nb_entites" | "calques" | "systeme">) {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) throw new Error("Session expirée : reconnectez-vous.");
  if (f.size > TAILLE_MAX) throw new Error("Fichier trop lourd (50 Mo au maximum).");
  const chemin = `${u.user.id}/${crypto.randomUUID()}-${propre(f.name)}`;
  const up = await supabase.storage.from(BUCKET).upload(chemin, f, { contentType: "application/octet-stream", upsert: false });
  if (up.error) throw new Error("Envoi du fichier refusé : " + up.error.message);
  const r = await supabase.from("donnees_experts").update({ ...champs, chemin, fichier_nom: f.name, taille: f.size, format: f.name.split(".").pop()!.toUpperCase(), depose_le: new Date().toISOString() }).eq("id", d.id).select("id");
  if (r.error || !r.data?.length) { await supabase.storage.from(BUCKET).remove([chemin]); throw new Error(r.error?.message || "Seul le déposant ou un administrateur peut mettre à jour cette donnée."); }
  await supabase.storage.from(BUCKET).remove([d.chemin]);
}
