// Démonstration OGECI · traçabilité nationale des dossiers techniques (données fictives).
// Chaîne de confiance : l'Ordre signe le certificat de chaque cabinet ; le cabinet signe chaque dossier (QR code) ;
// le registre garde l'empreinte SHA-256 du PDF émis : toute retouche du fichier est détectée à la réception.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import proj4 from "proj4";
import qrcode from "qrcode-generator";
import { supabase } from "./supabase";
import type { MapLot } from "./domain";
import { TABLEAU_ORDRE } from "./tableauOrdre";

export type Cabinet = { id: number; numero_ordre: string; nom: string; geometre: string; ville: string; statut: "inscrit" | "suspendu" | "radie"; cle_publique: JsonWebKey; cle_privee: JsonWebKey; certificat: string; cree_le: string };
export type Dossier = { id: number; numero: string; cabinet_id: number; reference: string; lotissement: string; ilot: string; lot: string; surface: number; demandeur: string; bornes: { nom: string; x: number; y: number }[]; charge_qr: string; pdf_sha256: string; pdf_b64: string; statut: "valide" | "annule"; motif: string | null; recu_le: string | null; recu_par: string | null; emis_le: string };
export type Charge = { v: 1; n: string; c: string; r: string; z: string; i: string; l: string; s: number; d: string; t: string };

const PREFIXE = "OGECI-DT1";
const ALGO = { name: "ECDSA", namedCurve: "P-256" } as const;
const SIGN = { name: "ECDSA", hash: "SHA-256" } as const;
const UTM30 = "+proj=utm +zone=30 +datum=WGS84 +units=m +no_defs";

// ------------------------------------------------------------ outils
const b64u = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b instanceof Uint8Array ? b : new Uint8Array(b)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deb64u = (s: string) => { const t = s.replace(/-/g, "+").replace(/_/g, "/"); const bin = atob(t + "===".slice((t.length + 3) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
export const toB64 = (u: Uint8Array) => { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export const fromB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export async function sha256(data: Uint8Array | string) {
  const u = typeof data === "string" ? new TextEncoder().encode(data) : data;
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", u))].map(b => b.toString(16).padStart(2, "0")).join("");
}
const normNom = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z]/g, "");
export const empreinteDemandeur = async (s: string) => (await sha256(normNom(s))).slice(0, 12);
export const initiales = (s: string) => s.trim().split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase() + ".").join(" ");

async function importer(jwk: JsonWebKey, prive: boolean) { return crypto.subtle.importKey("jwk", jwk, ALGO, false, [prive ? "sign" : "verify"]); }
async function signer(jwk: JsonWebKey, texte: string) { return b64u(await crypto.subtle.sign(SIGN, await importer(jwk, true), new TextEncoder().encode(texte))); }
async function verifierSig(jwk: JsonWebKey, texte: string, sig: string) {
  try { return await crypto.subtle.verify(SIGN, await importer(jwk, false), deb64u(sig), new TextEncoder().encode(texte)); } catch { return false; }
}
async function nouvellesCles() {
  const k = await crypto.subtle.generateKey(ALGO, true, ["sign", "verify"]);
  const pub = await crypto.subtle.exportKey("jwk", k.publicKey), priv = await crypto.subtle.exportKey("jwk", k.privateKey);
  return { pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } as JsonWebKey, priv };
}
const texteCertificat = (c: Pick<Cabinet, "numero_ordre" | "nom" | "geometre" | "cle_publique">) => JSON.stringify([c.numero_ordre, c.nom, c.geometre, c.cle_publique.x, c.cle_publique.y]);

// ------------------------------------------------------------ données
export async function charger() {
  const [p, c, d] = await Promise.all([
    supabase.from("demo_dt_params").select("*"),
    supabase.from("demo_dt_cabinets").select("*").order("numero_ordre"),
    supabase.from("demo_dt_dossiers").select("id,numero,cabinet_id,reference,lotissement,ilot,lot,surface,demandeur,bornes,charge_qr,pdf_sha256,statut,motif,recu_le,recu_par,emis_le").order("id", { ascending: false }),
  ]);
  const err = p.error || c.error || d.error;
  if (err) throw new Error(/does not exist|relation|schema cache/i.test(err.message) ? "Tables de démonstration absentes : exécutez le script « démo 13 » dans Supabase." : err.message);
  const ordre = (p.data || []).find(x => x.cle === "ordre")?.valeur as { pub: JsonWebKey; priv: JsonWebKey } | undefined;
  return { ordre, cabinets: (c.data || []) as Cabinet[], dossiers: (d.data || []) as unknown as Dossier[] };
}
export async function pdfDuDossier(id: number) {
  const r = await supabase.from("demo_dt_dossiers").select("pdf_b64").eq("id", id).single();
  if (r.error) throw new Error(r.error.message);
  return fromB64(r.data.pdf_b64 as string);
}

// Cabinets fictifs : seuls émetteurs des dossiers de démonstration, et seul cas de suspension (aucun statut inventé pour un géomètre-expert réel).
const CABINETS_FICTIFS: [string, string, string, string, Cabinet["statut"]][] = [
  ["DEMO-01", "Cabinet de démonstration Lagune", "Géomètre-expert fictif A", "Abidjan", "inscrit"],
  ["DEMO-02", "Cabinet de démonstration Savane", "Géomètre-expert fictif B", "Korhogo-Ferkessédougou-Boundiali", "inscrit"],
  ["DEMO-03", "Cabinet de démonstration Horizon", "Géomètre-expert fictif C", "Bouaké-Katiola", "suspendu"],
];
const DEMANDEURS = ["KOUASSI Jean", "TRAORÉ Fatou", "N'DRI Ange", "BAMBA Moussa", "KONÉ Awa", "YAPI Christian", "DIALLO Ibrahim", "ASSI Florence"];

/** Crée la démonstration : clé de l'Ordre, 5 cabinets fictifs avec leur certificat, 8 dossiers sur des lots réels de la carte. */
export async function initialiser(lots: MapLot[], prog?: (m: string) => void) {
  prog?.("Effacement de l'ancienne démonstration…");
  await supabase.from("demo_dt_dossiers").delete().gt("id", 0);
  await supabase.from("demo_dt_cabinets").delete().gt("id", 0);
  prog?.("Clé de signature de l'Ordre…");
  const ordre = await nouvellesCles();
  const r0 = await supabase.from("demo_dt_params").upsert({ cle: "ordre", valeur: ordre });
  if (r0.error) throw new Error(r0.error.message);
  const cabs: Cabinet[] = [];
  const reels = TABLEAU_ORDRE.map(([region, geometre, cabinet], k) => [`GE-${String(k + 1).padStart(3, "0")}`, cabinet, geometre, region, "inscrit"] as [string, string, string, string, Cabinet["statut"]]);
  const lignes = [];
  for (const [numero_ordre, nom, geometre, ville, statut] of [...CABINETS_FICTIFS, ...reels]) {
    prog?.(`Certificat du cabinet ${numero_ordre}…`);
    const k = await nouvellesCles();
    const base = { numero_ordre, nom, geometre, ville, statut: "inscrit" as Cabinet["statut"], cle_publique: k.pub, cle_privee: k.priv };
    lignes.push({ ...base, certificat: await signer(ordre.priv, texteCertificat(base)), _statut: statut });
  }
  prog?.("Inscription au tableau…");
  const r = await supabase.from("demo_dt_cabinets").insert(lignes.map(({ _statut, ...l }) => (void _statut, l))).select();
  if (r.error) throw new Error(r.error.message);
  for (const c of r.data as Cabinet[]) cabs.push({ ...c, statut: lignes.find(l => l.numero_ordre === c.numero_ordre)!._statut });
  const demo = cabs.filter(c => c.numero_ordre.startsWith("DEMO-")).sort((x, y) => x.numero_ordre.localeCompare(y.numero_ordre));
  const choix = lots.filter(l => /^[1-9]\d*$/.test(String(l.ilot)) && /^[1-9]\d*$/.test(String(l.lot)) && l.area > 100 && l.area < 5000).slice(0, 400);
  for (let k = 0; k < 8 && choix.length; k++) {
    const lot = choix[(k * 47) % choix.length], cab = { ...demo[k % 3], statut: "inscrit" as Cabinet["statut"] };
    prog?.(`Émission du dossier ${k + 1}/8…`);
    try { await emettre(cab, lot, DEMANDEURS[k], new Date(Date.now() - (30 - k * 3) * 86400000)); } catch (e) { console.error("[traçabilité] dossier", k + 1, lot, e); throw new Error(`Dossier ${k + 1} (îlot ${lot.ilot}, lot ${lot.lot}) : ${(e as Error).message}`); }
  }
  for (const c of cabs.filter(c => c.statut !== "inscrit")) await changerStatutCabinet(c.id, c.statut);
  const tous = await supabase.from("demo_dt_dossiers").select("id").order("id");
  if (tous.data && tous.data.length > 2) await supabase.from("demo_dt_dossiers").update({ statut: "annule", motif: "Erreur sur le demandeur (démonstration)" }).eq("id", tous.data[1].id);
}

// ------------------------------------------------------------ émission d'un dossier certifié
export function bornesDuLot(lot: MapLot) {
  const g = lot.geometry as { type: string; coordinates: number[][][] | number[][][][] };
  const ring = (g.type === "Polygon" ? (g.coordinates as number[][][])[0] : (g.coordinates as number[][][][])[0][0]).slice();
  if (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]) ring.pop();
  return ring.map(([lon, lat], k) => { const [x, y] = proj4("EPSG:4326", UTM30, [lon, lat]); return { nom: "B" + (k + 1), x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 }; });
}
async function prochainNumero(an: number) {
  const r = await supabase.from("demo_dt_dossiers").select("numero").like("numero", `DT-${an}-%`);
  const max = Math.max(0, ...(r.data || []).map(x => parseInt(String(x.numero).slice(8), 10) || 0));
  return `DT-${an}-${String(max + 1).padStart(5, "0")}`;
}
export async function emettre(cab: Cabinet, lot: MapLot, demandeur: string, date = new Date()) {
  if (cab.statut !== "inscrit") throw new Error("Ce cabinet n'est pas inscrit au tableau de l'Ordre : il ne peut pas émettre de dossier.");
  const numero = await prochainNumero(date.getFullYear());
  const bornes = bornesDuLot(lot);
  const charge: Charge = { v: 1, n: numero, c: cab.numero_ordre, r: lot.reference, z: lot.locality && !/non renseign/i.test(lot.locality) ? lot.locality : "Flakié", i: lot.ilot, l: lot.lot, s: Math.round(lot.area * 100) / 100, d: await empreinteDemandeur(demandeur), t: date.toISOString().slice(0, 10) };
  const texte = JSON.stringify(charge);
  const qr = `${PREFIXE}.${b64u(new TextEncoder().encode(texte))}.${await signer(cab.cle_privee, texte)}`;
  const pdf = await fabriquerPdf({ cab, charge, demandeur, bornes, qr, date });
  const r = await supabase.from("demo_dt_dossiers").insert({
    numero, cabinet_id: cab.id, reference: lot.reference, lotissement: charge.z, ilot: lot.ilot, lot: lot.lot, surface: charge.s, demandeur, bornes,
    charge_qr: qr, pdf_sha256: await sha256(pdf), pdf_b64: toB64(pdf), emis_le: date.toISOString(),
  }).select("id,numero").single();
  if (r.error) throw new Error(r.error.message);
  return { ...r.data, pdf };
}

// ------------------------------------------------------------ PDF du dossier (démonstration)
function qrPng(texte: string) {
  const q = qrcode(0, "M"); q.addData(texte, "Byte"); q.make();
  const n = q.getModuleCount(), px = 6, t = (n + 8) * px, cv = document.createElement("canvas"); cv.width = cv.height = t;
  const g = cv.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, t, t); g.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) g.fillRect((c + 4) * px, (r + 4) * px, px, px);
  return fromB64(cv.toDataURL("image/png").split(",")[1]);
}
export async function fabriquerPdf(o: { cab: Pick<Cabinet, "nom" | "geometre" | "numero_ordre" | "ville">; charge: Charge; demandeur: string; bornes: { nom: string; x: number; y: number }[]; qr: string; date: Date }) {
  const doc = await PDFDocument.create();
  const fixe = new Date(o.date.toISOString().slice(0, 10) + "T12:00:00Z");
  doc.setTitle(`Dossier technique ${o.charge.n}`); doc.setAuthor(o.cab.nom); doc.setSubject(o.qr); doc.setKeywords(["OGECI", o.charge.n, o.cab.numero_ordre]);
  doc.setProducer("Plateforme nationale foncière de l'OGECI (démonstration)"); doc.setCreator("OGECI Géofoncier"); doc.setCreationDate(fixe); doc.setModificationDate(fixe);
  const p = doc.addPage([595.28, 841.89]);
  const F = await doc.embedFont(StandardFonts.Helvetica), FB = await doc.embedFont(StandardFonts.HelveticaBold);
  const vert = rgb(0.043, 0.478, 0.275), gris = rgb(0.38, 0.42, 0.4), noir = rgb(0.09, 0.13, 0.11);
  const T = (s: string, x: number, y: number, size = 10, f = F, c = noir) => p.drawText(s.replace(/[\u202f\u00a0\u2009]/g, " ").replace(/[^\x20-\x7e\u00a0-\u00ff\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20ac\u0152\u0153]/g, "?"), { x, y, size, font: f, color: c });
  p.drawRectangle({ x: 0, y: 791, width: 595.28, height: 51, color: vert });
  T("ORDRE DES GÉOMÈTRES-EXPERTS DE CÔTE D'IVOIRE · REGISTRE NATIONAL", 36, 820, 9, FB, rgb(1, 1, 1));
  T("Document de démonstration – données fictives – sans valeur juridique", 36, 804, 8, F, rgb(0.85, 0.95, 0.9));
  T(o.cab.nom.toUpperCase(), 36, 760, 13, FB); T(`N° d'inscription au tableau de l'Ordre : ${o.cab.numero_ordre} · ${o.cab.ville}`, 36, 744, 9, F, gris);
  T(o.cab.geometre, 36, 731, 9, F, gris);
  T("DOSSIER TECHNIQUE DE MORCELLEMENT", 36, 696, 16, FB, vert); T(`N° ${o.charge.n}`, 36, 678, 12, FB);
  const L = (a: string, b: string, y: number) => { T(a, 36, y, 9, F, gris); T(b, 170, y, 10, FB); };
  L("Lotissement", o.charge.z, 650); L("Îlot", o.charge.i, 634); L("Lot", o.charge.l, 618); L("Référence", o.charge.r, 602);
  L("Contenance", `${o.charge.s.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} m²`, 586); L("Demandeur", o.demandeur, 570); L("Date d'émission", o.date.toLocaleDateString("fr-FR"), 554);
  // plan du lot
  const xs = o.bornes.map(b => b.x), ys = o.bornes.map(b => b.y), minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  const box = { x: 330, y: 505, w: 230, h: 150 }, k = Math.min(box.w / (maxx - minx || 1), box.h / (maxy - miny || 1)) * 0.8;
  const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2, P = (b: { x: number; y: number }) => ({ x: box.x + box.w / 2 + (b.x - cx) * k, y: box.y + box.h / 2 + (b.y - cy) * k });
  p.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, borderColor: rgb(0.85, 0.88, 0.86), borderWidth: 1 });
  o.bornes.forEach((b, i) => { const a = P(b), c = P(o.bornes[(i + 1) % o.bornes.length]); p.drawLine({ start: a, end: c, thickness: 1.4, color: vert }); p.drawCircle({ x: a.x, y: a.y, size: 2.2, color: noir }); T(b.nom, a.x + 3, a.y + 3, 7, FB); });
  T("Plan du lot (UTM 30 N)", box.x, box.y - 12, 7, F, gris);
  // tableau des bornes
  T("TABLEAU DES COORDONNÉES (WGS 84 / UTM 30 N)", 36, 488, 10, FB);
  T("Borne", 36, 470, 8, FB, gris); T("X (m)", 110, 470, 8, FB, gris); T("Y (m)", 220, 470, 8, FB, gris);
  o.bornes.slice(0, 20).forEach((b, i) => { const y = 455 - i * 14; T(b.nom, 36, y, 9); T(b.x.toFixed(3), 110, y, 9); T(b.y.toFixed(3), 220, y, 9); });
  // QR code signé
  const img = await doc.embedPng(qrPng(o.qr));
  p.drawImage(img, { x: 405, y: 90, width: 150, height: 150 });
  T("Vérification du dossier", 405, 248, 9, FB); T("QR code signé par le cabinet,", 405, 78, 7, F, gris); T("certifié par l'Ordre.", 405, 69, 7, F, gris);
  T("Signature et cachet du géomètre-expert", 36, 160, 9, F, gris); p.drawLine({ start: { x: 36, y: 110 }, end: { x: 300, y: 110 }, thickness: 0.6, color: gris });
  T(`Empreinte du registre : la moindre modification de ce fichier est détectée à la réception (${o.charge.n}).`, 36, 40, 7, F, gris);
  return await doc.save({ useObjectStreams: false });
}

// ------------------------------------------------------------ vérification (espace Ministère)
export type Verif = {
  charge?: Charge; cabinet?: Cabinet; dossier?: Dossier; fichier?: "identique" | "modifie" | null;
  points: { ok: boolean | null; libelle: string; detail: string }[]; verdict: "authentique" | "refuse" | "inconnu";
};
export function lireQr(qr: string): { charge: Charge; texte: string; sig: string } | null {
  const m = /^OGECI-DT1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(qr.trim());
  if (!m) return null;
  try { const texte = new TextDecoder().decode(deb64u(m[1])); return { charge: JSON.parse(texte) as Charge, texte, sig: m[2] }; } catch { return null; }
}
export async function qrDuPdf(octets: Uint8Array) {
  try { const d = await PDFDocument.load(octets, { updateMetadata: false }); return d.getSubject() || null; } catch { return null; }
}
export async function verifier(src: { qr?: string; pdf?: Uint8Array; nom?: string }, ordre: { pub: JsonWebKey } | undefined, cabinets: Cabinet[], dossiers: Dossier[]): Promise<Verif> {
  const points: Verif["points"] = [];
  let qr = src.qr || null, fichier: Verif["fichier"] = null, hash: string | null = null;
  if (src.pdf) { hash = await sha256(src.pdf); qr = qr || await qrDuPdf(src.pdf); }
  const lu = qr ? lireQr(qr) : null;
  if (!lu) {
    const parHash = hash ? dossiers.find(d => d.pdf_sha256 === hash) : undefined;
    if (!parHash) return { points: [{ ok: false, libelle: "QR code OGECI", detail: src.pdf ? "aucun QR code OGECI dans ce fichier" : "QR code illisible ou étranger au registre de l'Ordre" }], verdict: "inconnu" };
    qr = parHash.charge_qr; return verifier({ qr, pdf: src.pdf }, ordre, cabinets, dossiers);
  }
  const { charge, texte, sig } = lu;
  const cab = cabinets.find(c => c.numero_ordre === charge.c);
  const dos = dossiers.find(d => d.numero === charge.n);
  // 1. cabinet et certificat de l'Ordre
  const certOk = !!(cab && ordre && await verifierSig(ordre.pub, texteCertificat(cab), cab.certificat));
  points.push({ ok: certOk, libelle: "Cabinet certifié par l'Ordre", detail: cab ? `${cab.nom} · ${cab.numero_ordre} · ${cab.geometre}` + (certOk ? "" : " · certificat invalide") : `cabinet ${charge.c} inconnu du tableau` });
  // 2. signature du dossier
  const sigOk = !!(cab && await verifierSig(cab.cle_publique, texte, sig));
  points.push({ ok: sigOk, libelle: "Signature du dossier", detail: sigOk ? "le QR code a bien été signé par ce cabinet ; son contenu n'a pas été modifié" : "signature invalide : QR code falsifié ou recopié d'un autre dossier" });
  // 3. statut du cabinet
  if (cab) points.push({ ok: cab.statut === "inscrit", libelle: "Cabinet inscrit au tableau", detail: cab.statut === "inscrit" ? "inscrit et à jour" : `cabinet ${cab.statut === "suspendu" ? "suspendu" : "radié"} par l'Ordre` });
  // 4. registre
  points.push({ ok: !!dos && dos.statut === "valide", libelle: "Enregistré au registre national", detail: !dos ? "numéro absent du registre" : dos.statut === "annule" ? `dossier annulé : ${dos.motif || ""}` : `${dos.numero} émis le ${new Date(dos.emis_le).toLocaleDateString("fr-FR")}` });
  // 5. fichier
  if (src.pdf && dos) {
    fichier = hash === dos.pdf_sha256 ? "identique" : "modifie";
    points.push({ ok: fichier === "identique", libelle: "Fichier PDF intact", detail: fichier === "identique" ? "identique, octet pour octet, au fichier émis par le cabinet" : "le fichier a été modifié après son émission (empreinte différente)" });
  }
  // 6. cohérence des données signées avec le registre
  if (dos) {
    const coherent = dos.lot === charge.l && dos.ilot === charge.i && Math.abs(Number(dos.surface) - charge.s) < 0.01 && (await empreinteDemandeur(dos.demandeur)) === charge.d;
    points.push({ ok: coherent, libelle: "Données signées conformes au registre", detail: coherent ? "lot, îlot, contenance et demandeur concordent" : "écart entre le QR code et le registre" });
  }
  if (!src.pdf && dos) points.push({ ok: null, libelle: "Comparer avec le document présenté", detail: `le document doit porter : demandeur ${dos.demandeur}, îlot ${dos.ilot}, lot ${dos.lot}, ${Number(dos.surface).toLocaleString("fr-FR")} m²` });
  // 7. réception
  if (dos?.recu_le) points.push({ ok: null, libelle: "Déjà reçu par le ministère", detail: `le ${new Date(dos.recu_le).toLocaleString("fr-FR")} par ${dos.recu_par || "—"} : attention à une double présentation` });
  const bloquant = points.filter(x => x.ok === false).length;
  return { charge, cabinet: cab, dossier: dos, fichier, points, verdict: bloquant ? "refuse" : "authentique" };
}
export async function marquerRecu(id: number, agent: string) {
  const r = await supabase.from("demo_dt_dossiers").update({ recu_le: new Date().toISOString(), recu_par: agent }).eq("id", id);
  if (r.error) throw new Error(r.error.message);
}
export async function changerStatutCabinet(id: number, statut: Cabinet["statut"]) {
  const r = await supabase.from("demo_dt_cabinets").update({ statut }).eq("id", id);
  if (r.error) throw new Error(r.error.message);
}
export async function annulerDossier(id: number, motif: string) {
  const r = await supabase.from("demo_dt_dossiers").update({ statut: "annule", motif }).eq("id", id);
  if (r.error) throw new Error(r.error.message);
}
/** Copie falsifiée pour la démonstration : même QR code, demandeur changé. */
export async function copieFalsifiee(d: Dossier, cab: Cabinet) {
  const lu = lireQr(d.charge_qr)!;
  return fabriquerPdf({ cab, charge: lu.charge, demandeur: "ZADI Marcel", bornes: d.bornes, qr: d.charge_qr, date: new Date(d.emis_le) });
}
