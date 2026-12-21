import { useEffect, useRef, useState } from "react";
import proj4 from "proj4";
import type { Map as LeafletMap, LayerGroup } from "leaflet";
import * as X from "../lib/donneesExperts";
import { useAuth } from "./AuthGate";

// Données DWG partagées par les géomètres-experts, superposées à la carte foncière.
const COULEURS = ["#d81b60", "#1e88e5", "#8e24aa", "#f4511e", "#00897b", "#6d4c41", "#3949ab", "#c0ca33", "#5e35b1", "#e53935"];
const jour = (s: string) => new Date(s.length === 10 ? s + "T12:00:00" : s).toLocaleDateString("fr-FR");
const carte = () => (window as unknown as { __ogeciMap?: LeafletMap }).__ogeciMap;
const projeter = (sys: string) => { const def = `+proj=utm +zone=${sys.slice(-2)} +datum=WGS84 +units=m +no_defs`; return (p: [number, number]) => { const [lon, lat] = proj4(def, "EPSG:4326", p); return [lat, lon] as [number, number]; }; };

export default function CouchesDWG() {
  const { profile } = useAuth();
  const admin = profile.role === "administrateur";
  const [msg, setMsg] = useState("");
  async function supprimer(d: X.Donnee) {
    if (!confirm(`Supprimer définitivement le plan « ${d.titre} » (${d.expert_nom}) ? Le fichier sera effacé de la plateforme pour tous les confrères.`)) return;
    try { couches.current.get(d.id)?.remove(); couches.current.delete(d.id); cache.current.delete(d.id); await X.supprimer(d); setMsg(`« ${d.titre} » a été supprimé.`); window.dispatchEvent(new Event("ogeci-donnees-maj")); }
    catch (e) { setMsg((e as Error).message); }
  }
  const [liste, setListe] = useState<X.Donnee[]>([]), [actives, setActives] = useState<Record<string, "charge" | "ok" | string>>({}), [emprises, setEmprises] = useState(true), [ouvert, setOuvert] = useState(true);
  const couches = useRef(new Map<string, LayerGroup>()), cadre = useRef<LayerGroup | null>(null), cache = useRef(new Map<string, X.Dessin>());
  const geo = liste.filter(d => d.systeme.startsWith("EPSG:326"));
  const couleur = (d: X.Donnee) => COULEURS[Math.max(0, liste.indexOf(d)) % COULEURS.length];

  useEffect(() => { X.lister().then(setListe).catch(() => setListe([])); const f = () => X.lister().then(setListe).catch(() => {}); window.addEventListener("ogeci-donnees-maj", f); return () => window.removeEventListener("ogeci-donnees-maj", f); }, []);

  // emprises (rectangles) de toutes les données géoréférencées
  useEffect(() => {
    let annule = false;
    (async () => {
      const L = await import("leaflet");
      for (let i = 0; i < 50 && !carte(); i++) await new Promise(r => setTimeout(r, 200));
      const m = carte(); if (!m || annule) return;
      cadre.current?.remove(); cadre.current = null;
      if (!emprises) return;
      const g = L.layerGroup();
      for (const d of geo) {
        if (!d.emprise || d.emprise.length < 4) continue;
        const P = projeter(d.systeme), [x0, y0, x1, y1] = d.emprise;
        const r = L.polygon([P([x0, y0]), P([x1, y0]), P([x1, y1]), P([x0, y1])], { color: couleur(d), weight: 1.5, dashArray: "6 5", fillOpacity: 0.04 });
        r.bindTooltip(`<b>${d.titre.replace(/[<>&]/g, "")}</b><br>${d.expert_nom.replace(/[<>&]/g, "")}<br>Mise à jour du ${jour(d.date_maj)}<br><i>Cliquez pour afficher le dessin</i>`, { sticky: true });
        r.on("click", () => basculer(d, true));
        r.addTo(g);
      }
      g.addTo(m); cadre.current = g;
    })();
    return () => { annule = true; };
  }, [liste, emprises]);

  async function basculer(d: X.Donnee, forcer?: boolean) {
    const m = carte(); if (!m) return;
    const deja = couches.current.get(d.id);
    if (deja && !forcer) { deja.remove(); couches.current.delete(d.id); setActives(a => { const b = { ...a }; delete b[d.id]; return b; }); return; }
    if (deja) { m.fitBounds((deja as unknown as { getBounds: () => import("leaflet").LatLngBounds }).getBounds(), { padding: [30, 30] }); return; }
    setActives(a => ({ ...a, [d.id]: "charge" }));
    try {
      const L = await import("leaflet");
      let M = cache.current.get(d.id);
      if (!M) { M = await X.lireDessin(await X.contenu(d), d.fichier_nom); cache.current.set(d.id, M); }
      const P = projeter(d.systeme), c = couleur(d), g = L.featureGroup();
      let n = 0;
      for (const p of M.polys) { if (n++ > 60000) break; L.polyline(p.pts.map(P), { color: c, weight: 1.3, interactive: false }).addTo(g); }
      for (const k of M.circles.slice(0, 10000)) L.circle(P([k.x, k.y]), { radius: k.r, color: c, weight: 1, fill: false, interactive: false }).addTo(g);
      const textes = M.texts.length <= 3000 ? M.texts : [];
      for (const t of textes) L.marker(P([t.x, t.y]), { interactive: false, keyboard: false, icon: L.divIcon({ className: "", html: `<span class="dwg-txt" style="color:${c}">${t.s.replace(/[<>&]/g, "")}</span>`, iconSize: [0, 0] }) }).addTo(g);
      g.addTo(m); couches.current.set(d.id, g);
      const b = g.getBounds(); if (b.isValid()) m.fitBounds(b, { padding: [30, 30] });
      setActives(a => ({ ...a, [d.id]: "ok" }));
    } catch (e) { setActives(a => ({ ...a, [d.id]: "Erreur : " + (e as Error).message })); }
  }
  useEffect(() => () => { couches.current.forEach(g => g.remove()); cadre.current?.remove(); }, []);

  return <section className="card layer-card dwg-card">
    <h2 onClick={() => setOuvert(o => !o)} style={{ cursor: "pointer" }}>Données DWG des géomètres-experts ({geo.length}) {ouvert ? "▾" : "▸"}</h2>
    {ouvert && <div className="layer-list">
      <label><span><i className="legend-line" style={{ borderTopColor: "#d81b60" }} /><b>Emprises des données partagées</b></span><input type="checkbox" checked={emprises} onChange={e => setEmprises(e.target.checked)} /></label>
      {geo.length ? geo.map(d => {
        const etat = actives[d.id];
        return <label key={d.id} className="dwg-item"><span><i className="dwg-pastille" style={{ background: couleur(d) }} /><span><b>{d.titre}</b><small>{d.expert_nom} · mise à jour du {jour(d.date_maj)}{d.localite ? ` · ${d.localite}` : ""}</small>{etat && etat !== "ok" && <small className={etat === "charge" ? "dwg-charge" : "dwg-err"}>{etat === "charge" ? "Chargement du dessin…" : etat}</small>}</span></span>
          <span className="dwg-acts"><input type="checkbox" checked={!!etat && etat !== "charge" && !etat.startsWith("Erreur")} disabled={etat === "charge"} onChange={() => basculer(d)} />{(admin || d.depose_par === profile.id) && <button type="button" className="dwg-suppr" title="Supprimer ce plan de la plateforme" onClick={e => { e.preventDefault(); e.stopPropagation(); supprimer(d); }}>Supprimer</button>}</span></label>;
      }) : <p className="muted">Aucune donnée DWG géoréférencée partagée pour l'instant. Ajoutez-en avec « Importer des données ».</p>}
      {msg && <p className="dwg-msg">{msg}</p>}
      {liste.length > geo.length && <p className="muted">{liste.length - geo.length} donnée(s) non géoréférencée(s) : visibles seulement dans « Importer des données ».</p>}
    </div>}
  </section>;
}
