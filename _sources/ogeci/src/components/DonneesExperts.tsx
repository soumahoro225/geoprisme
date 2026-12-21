import { useEffect, useMemo, useRef, useState } from "react";
import proj4 from "proj4";
import type { Map as LeafletMap } from "leaflet";
import { useAuth } from "./AuthGate";
import { TABLEAU_ORDRE } from "../lib/tableauOrdre";
import * as X from "../lib/donneesExperts";

const taille = (n: number) => n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`;
const jour = (s: string) => new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("fr-FR");
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const SYSTEMES: [string, string][] = [["EPSG:32630", "WGS 84 / UTM 30 N"], ["EPSG:32629", "WGS 84 / UTM 29 N"], ["LOCAL", "Local / non géoréférencé"]];
const nomSysteme = (s: string) => SYSTEMES.find(x => x[0] === s)?.[1] || s;

export default function DonneesExperts() {
  const { profile } = useAuth();
  const [liste, setListe] = useState<X.Donnee[]>([]), [erreur, setErreur] = useState(""), [msg, setMsg] = useState(""), [occupe, setOccupe] = useState("");
  const [q, setQ] = useState(""), [vue, setVue] = useState<X.Donnee | null>(null), [maj, setMaj] = useState<X.Donnee | null>(null);
  const charger = () => X.lister().then(l => { setListe(l); setErreur(""); window.dispatchEvent(new Event("ogeci-donnees-maj")); }).catch(e => setErreur(e.message));
  useEffect(() => { charger(); }, []);
  const admin = profile.role === "administrateur";
  const filtres = liste.filter(d => !q || `${d.titre} ${d.expert_nom} ${d.expert_cabinet} ${d.localite} ${d.description} ${d.fichier_nom}`.toLowerCase().includes(q.toLowerCase()));
  const act = async (lib: string, f: () => Promise<unknown>, ok?: string) => { setOccupe(lib); setMsg(""); try { await f(); if (ok) setMsg(ok); await charger(); } catch (e) { setMsg((e as Error).message); } finally { setOccupe(""); } };

  return <div className="dx-body">
    <Depot onDepose={() => { setMsg("Donnée partagée avec succès : vos confrères peuvent la consulter et la télécharger."); charger(); }} />
    <section className="import-card dx-liste">
      <div className="import-step"><b>3</b><div><h3>Données partagées par les géomètres-experts</h3><p>Consultez les dessins de vos confrères sur la carte et téléchargez-les. Chaque fiche indique l'expert propriétaire et la date de sa dernière mise à jour.</p></div></div>
      <input className="dx-search" placeholder="Rechercher : expert, cabinet, localité, titre…" value={q} onChange={e => setQ(e.target.value)} />
      {erreur && <p className="import-error">{erreur}</p>}
      {msg && <p className={/succès|mise à jour/i.test(msg) ? "import-success" : "import-error"}>{msg}</p>}
      {occupe && <p className="dx-occupe">{occupe}</p>}
      {filtres.length ? <div className="dx-cartes">{filtres.map(d => {
        const moi = d.depose_par === profile.id;
        return <article key={d.id} className="dx-carte">
          <header><i>{d.format}</i><div><strong>{d.titre}</strong><span>{d.localite || "Localité non précisée"}</span></div></header>
          <dl><dt>Expert propriétaire</dt><dd>{d.expert_nom}{d.expert_cabinet ? ` · ${d.expert_cabinet}` : ""}</dd><dt>Dernière mise à jour</dt><dd><b>{jour(d.date_maj)}</b></dd><dt>Système</dt><dd>{nomSysteme(d.systeme)}</dd><dt>Fichier</dt><dd>{d.fichier_nom} · {taille(d.taille)}{d.nb_entites ? ` · ${d.nb_entites.toLocaleString("fr-FR")} objets` : ""}</dd><dt>Déposé</dt><dd>le {jour(d.depose_le)}{d.depose_par_nom ? ` par ${d.depose_par_nom}` : ""} · {d.nb_telechargements} téléchargement{d.nb_telechargements > 1 ? "s" : ""}</dd></dl>
          {d.description && <p className="dx-desc">{d.description}</p>}
          <div className="dx-acts">
            <button className="dx-btn" onClick={() => setVue(d)}>Voir</button>
            <button className="dx-btn plein" onClick={() => act("Préparation du téléchargement…", () => X.telecharger(d))}>Télécharger</button>
            {(moi || admin) && <button className="dx-btn" onClick={() => setMaj(d)}>Mettre à jour</button>}
            {(moi || admin) && <button className="dx-btn danger" onClick={() => { if (confirm(`Retirer « ${d.titre} » de la plateforme ? Le fichier sera supprimé.`)) act("Suppression…", () => X.supprimer(d), "Donnée retirée de la plateforme."); }}>Retirer</button>}
          </div>
        </article>;
      })}</div> : !erreur && <div className="import-empty">{q ? "Aucune donnée ne correspond." : "Aucune donnée partagée pour le moment."}</div>}
    </section>
    {vue && <Visionneuse d={vue} onClose={() => setVue(null)} />}
    {maj && <MiseAJour d={maj} onClose={() => setMaj(null)} onFait={() => { setMaj(null); setMsg("Nouvelle version enregistrée : la date de mise à jour a été actualisée."); charger(); }} />}
  </div>;
}

// ------------------------------------------------------------ dépôt
function ChampExpert({ nom, setNom, cab, setCab }: { nom: string; setNom: (s: string) => void; cab: string; setCab: (s: string) => void }) {
  const choisir = (v: string) => { setNom(v); const e = TABLEAU_ORDRE.find(x => x[1] === v); if (e) setCab(e[2]); };
  const connu = TABLEAU_ORDRE.some(x => x[1] === nom.trim().toUpperCase());
  return <>
    <label>Nom du géomètre-expert propriétaire *<input list="dx-experts" value={nom} onChange={e => choisir(e.target.value)} placeholder="Choisir dans le tableau de l'Ordre ou saisir" required /></label>
    <label>Cabinet<input value={cab} onChange={e => setCab(e.target.value)} placeholder="Cabinet" /></label>
    <datalist id="dx-experts">{TABLEAU_ORDRE.map(([r, n, c]) => <option key={n + c} value={n}>{c} · {r}</option>)}</datalist>
    {nom.trim().length > 2 && !connu && <p className="dx-note">Ce nom ne figure pas au tableau de l'Ordre (édition de janvier 2024) : vérifiez l'orthographe.</p>}
  </>;
}

function Depot({ onDepose }: { onDepose: () => void }) {
  const { profile } = useAuth();
  const [f, setF] = useState<File | null>(null), [M, setM] = useState<{ emprise: number[]; nb: number; calques: string[]; systemeProbable: string } | null>(null);
  const [nom, setNom] = useState(""), [cab, setCab] = useState(""), [date, setDate] = useState(""), [titre, setTitre] = useState(""), [loc, setLoc] = useState(""), [desc, setDesc] = useState(""), [sys, setSys] = useState("EPSG:32630");
  const [etat, setEtat] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pret = nom.trim().length > 2 && !!date && date <= aujourdhui();
  const choisir = async (x?: File) => {
    if (!x) return; setErr(""); setM(null);
    if (!/\.(dwg|dxf)$/i.test(x.name)) { setErr("Format attendu : DWG (ou DXF)."); return; }
    if (x.size > X.TAILLE_MAX) { setErr("Fichier trop lourd (50 Mo au maximum)."); return; }
    setF(x); setTitre(t => t || x.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
    try { setEtat("Lecture du dessin…"); const d = await X.lireDessin(await x.arrayBuffer(), x.name, setEtat); const r = await X.resume(d); setM(r); setSys(r.systemeProbable); setEtat(""); }
    catch (e) { setEtat(""); setErr("Le dessin n'a pas pu être lu ici (" + (e as Error).message + "). Il peut quand même être partagé, mais sans aperçu."); }
  };
  const envoyer = async () => {
    if (!f || !pret) return; setBusy(true); setErr("");
    try {
      await X.deposer(f, { titre: titre.trim() || f.name, expert_nom: nom.trim(), expert_cabinet: cab.trim(), date_maj: date, localite: loc.trim(), description: desc.trim(), systeme: sys, emprise: M?.emprise || null, nb_entites: M?.nb ?? null, calques: M?.calques.slice(0, 200) || [], depose_par_nom: profile.full_name || profile.email });
      setF(null); setM(null); setTitre(""); setLoc(""); setDesc(""); setDate(""); if (input.current) input.current.value = ""; onDepose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return <section className="import-card">
    <div className="import-step"><b>1</b><div><h3>Identification de la donnée</h3><p>Obligatoire avant tout dépôt : le géomètre-expert propriétaire de la donnée et la date de sa dernière mise à jour.</p></div></div>
    <div className="import-fields">
      <ChampExpert nom={nom} setNom={setNom} cab={cab} setCab={setCab} />
      <label>Date de la dernière mise à jour *<input type="date" value={date} max={aujourdhui()} onChange={e => setDate(e.target.value)} required /></label>
      <label>Localité / lotissement<input value={loc} onChange={e => setLoc(e.target.value)} placeholder="Ex. Flakié, Bingerville" /></label>
    </div>
    <div className="import-step"><b>2</b><div><h3>Fichier DWG</h3><p>{pret ? "Déposez le dessin (DWG ou DXF, 50 Mo au maximum)." : "Renseignez d'abord le nom de l'expert et la date de mise à jour."}</p></div></div>
    <div className={`drop-zone ${f ? "has-file" : ""} ${pret ? "" : "dx-bloque"}`} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (pret) choisir(e.dataTransfer.files[0]); }} onClick={() => pret && input.current?.click()}>
      <input ref={input} type="file" accept=".dwg,.dxf" disabled={!pret} onChange={e => choisir(e.target.files?.[0])} />
      <i>{f ? "✓" : "⇧"}</i><strong>{f ? f.name : pret ? "Déposez votre fichier DWG ici" : "Dépôt verrouillé"}</strong><span>{f ? taille(f.size) : pret ? "ou cliquez pour parcourir" : "nom de l'expert et date de mise à jour requis"}</span>
    </div>
    {etat && <p className="dx-occupe">{etat}</p>}
    {M && (M.nb ? <p className="import-success">Dessin lu : {M.nb.toLocaleString("fr-FR")} objets sur {M.calques.length} calques.</p> : <p className="import-error">Aucun objet lisible dans ce dessin : il peut être partagé, mais sans aperçu sur la carte.</p>)}
    {f && <div className="import-fields">
      <label>Titre<input value={titre} onChange={e => setTitre(e.target.value)} /></label>
      <label>Système de coordonnées<select value={sys} onChange={e => setSys(e.target.value)}>{SYSTEMES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="dx-large">Description<textarea value={desc} onChange={e => setDesc(e.target.value)} placeholder="Nature du levé, contenu, réserves…" /></label>
    </div>}
    {err && <p className="import-error">{err}</p>}
    <button className="import-submit" disabled={busy || !f || !pret} onClick={envoyer}>{busy ? "Envoi en cours…" : "Partager avec les confrères"}</button>
  </section>;
}

// ------------------------------------------------------------ mise à jour d'une donnée
function MiseAJour({ d, onClose, onFait }: { d: X.Donnee; onClose: () => void; onFait: () => void }) {
  const [date, setDate] = useState(""), [f, setF] = useState<File | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(""), [nom, setNom] = useState(d.expert_nom), [cab, setCab] = useState(d.expert_cabinet);
  const go = async () => {
    if (!date) return setErr("La date de la dernière mise à jour est obligatoire.");
    setErr("");
    try {
      if (f) {
        setBusy("Lecture du dessin…"); let r: Awaited<ReturnType<typeof X.resume>> | null = null;
        try { r = await X.resume(await X.lireDessin(await f.arrayBuffer(), f.name, setBusy)); } catch { r = null; }
        setBusy("Envoi de la nouvelle version…");
        await X.remplacer(d, f, { date_maj: date, emprise: r?.emprise || null, nb_entites: r?.nb ?? null, calques: r?.calques.slice(0, 200) || [], systeme: d.systeme });
        if (nom !== d.expert_nom || cab !== d.expert_cabinet) await X.modifierFiche(d, { expert_nom: nom.trim(), expert_cabinet: cab.trim() });
      } else { setBusy("Enregistrement…"); await X.modifierFiche(d, { date_maj: date, expert_nom: nom.trim(), expert_cabinet: cab.trim() }); }
      onFait();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  return <div className="dx-modal"><div className="dx-dialog">
    <header><h3>Mettre à jour « {d.titre} »</h3><button onClick={onClose} aria-label="Fermer">×</button></header>
    <div className="import-fields">
      <ChampExpert nom={nom} setNom={setNom} cab={cab} setCab={setCab} />
      <label>Date de la dernière mise à jour *<input type="date" value={date} max={aujourdhui()} onChange={e => setDate(e.target.value)} /></label>
      <label>Nouvelle version du fichier (facultatif)<input type="file" accept=".dwg,.dxf" onChange={e => setF(e.target.files?.[0] || null)} /></label>
    </div>
    <p className="dx-note">Actuellement : mise à jour du {jour(d.date_maj)}, fichier {d.fichier_nom}.</p>
    {err && <p className="import-error">{err}</p>}{busy && <p className="dx-occupe">{busy}</p>}
    <button className="import-submit" disabled={!!busy || !date || nom.trim().length < 3} onClick={go}>Enregistrer la mise à jour</button>
  </div></div>;
}

// ------------------------------------------------------------ visionneuse (carte)
const PALETTE = ["#c0392b", "#1f6fb2", "#0b7a46", "#b26a00", "#7d3c98", "#16a085", "#a04000", "#2c3e50", "#c71585", "#556b2f"];
function Visionneuse({ d, onClose }: { d: X.Donnee; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), carte = useRef<LeafletMap | null>(null);
  const [etat, setEtat] = useState("Téléchargement du dessin…"), [calques, setCalques] = useState<string[]>([]), [info, setInfo] = useState("");
  const couleur = useMemo(() => { const m = new Map<string, string>(); return (l: string) => { if (!m.has(l)) m.set(l, PALETTE[m.size % PALETTE.length]); return m.get(l)!; }; }, []);
  useEffect(() => {
    let fini = false;
    (async () => {
      try {
        const buf = await X.contenu(d); if (fini) return;
        const M = await X.lireDessin(buf, d.fichier_nom, setEtat); if (fini) return;
        setEtat("Affichage…");
        const L = await import("leaflet");
        const geo = d.systeme.startsWith("EPSG:326");
        const def = geo ? `+proj=utm +zone=${d.systeme.slice(-2)} +datum=WGS84 +units=m +no_defs` : "";
        const conv = geo ? (p: [number, number]) => { const [lon, lat] = proj4(def, "EPSG:4326", p); return [lat, lon] as [number, number]; } : (p: [number, number]) => [p[1], p[0]] as [number, number];
        const m = L.map(box.current!, { preferCanvas: true, crs: geo ? L.CRS.EPSG3857 : L.CRS.Simple, minZoom: geo ? 5 : -12, maxZoom: geo ? 22 : 12, zoomSnap: 0.25 });
        carte.current = m;
        if (geo) {
          const plan = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 22, maxNativeZoom: 19, attribution: "© OpenStreetMap" });
          const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", { maxZoom: 22, maxNativeZoom: 19, attribution: "Esri" });
          plan.addTo(m); L.control.layers({ Plan: plan, Satellite: sat }, {}, { position: "topright" }).addTo(m);
        }
        L.control.scale({ imperial: false }).addTo(m);
        const groupes = new Map<string, ReturnType<typeof L.featureGroup>>();
        const grp = (l: string) => { if (!groupes.has(l)) groupes.set(l, L.featureGroup().addTo(m)); return groupes.get(l)!; };
        const MAX = 80000; let n = 0;
        for (const p of M.polys) { if (n++ > MAX) break; L.polyline(p.pts.map(conv), { color: couleur(p.l), weight: 1.2, interactive: false }).addTo(grp(p.l)); }
        for (const c of M.circles.slice(0, 20000)) { if (geo) L.circle(conv([c.x, c.y]), { radius: c.r, color: couleur(c.l), weight: 1, fill: false, interactive: false }).addTo(grp(c.l)); else L.circleMarker(conv([c.x, c.y]), { radius: 2, color: couleur(c.l), weight: 1, interactive: false }).addTo(grp(c.l)); }
        const textes = L.layerGroup();
        for (const t of M.texts.slice(0, 15000)) L.marker(conv([t.x, t.y]), { interactive: false, keyboard: false, icon: L.divIcon({ className: "", html: `<span class="dx-txt">${t.s.replace(/[<>&]/g, "")}</span>`, iconSize: [0, 0] }) }).addTo(textes);
        if (M.texts.length && M.texts.length <= 2500) textes.addTo(m);
        const tous = L.featureGroup([...groupes.values()]);
        const b = tous.getBounds(); if (b.isValid()) m.fitBounds(b, { padding: [20, 20] });
        const ctl = L.control.layers({}, { ...(M.texts.length ? { "Textes (numéros, cotes…)": textes } : {}), ...Object.fromEntries([...groupes].map(([l, g]) => [`<span style="color:${couleur(l)}">■</span> ${l}`, g])) }, { position: "topleft", collapsed: true }); ctl.addTo(m);
        setCalques([...groupes.keys()]);
        setInfo(`${M.polys.length.toLocaleString("fr-FR")} traits, ${M.circles.length.toLocaleString("fr-FR")} cercles, ${M.texts.length.toLocaleString("fr-FR")} textes${n > MAX ? " (affichage limité aux 80 000 premiers traits)" : ""}${geo ? "" : " · dessin non géoréférencé : affiché sans fond de carte"}`);
        setEtat("");
      } catch (e) { setEtat("Aperçu impossible : " + (e as Error).message + ". Le fichier reste téléchargeable."); }
    })();
    return () => { fini = true; carte.current?.remove(); carte.current = null; };
  }, [d]);
  return <div className="dx-modal"><div className="dx-dialog dx-viewer">
    <header><div><h3>{d.titre}</h3><span>{d.expert_nom}{d.expert_cabinet ? ` · ${d.expert_cabinet}` : ""} · mise à jour du {jour(d.date_maj)} · {nomSysteme(d.systeme)}</span></div>
      <button className="dx-btn plein" onClick={() => X.telecharger(d)}>Télécharger</button><button onClick={onClose} aria-label="Fermer">×</button></header>
    <div className="dx-map-wrap"><div className="dx-map" ref={box} />{etat && <p className="dx-map-etat">{etat}</p>}</div>
    {info && <p className="dx-note">{info} · {calques.length} calques (menu en haut à gauche pour les afficher ou les masquer).</p>}
  </div></div>;
}
