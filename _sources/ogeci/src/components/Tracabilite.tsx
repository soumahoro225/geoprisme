import { useEffect, useMemo, useRef, useState } from "react";
import jsQR from "jsqr";
import type { MapLot } from "../lib/domain";
import type { OgeciProfile } from "../lib/supabase";
import * as T from "../lib/tracabilite";

type Onglet = "ordre" | "emettre" | "registre" | "ministere";
const STATUT: Record<T.Cabinet["statut"], string> = { inscrit: "Inscrit", suspendu: "Suspendu", radie: "Radié" };
const dl = (octets: Uint8Array, nom: string) => { const u = URL.createObjectURL(new Blob([octets as BlobPart], { type: "application/pdf" })); const a = document.createElement("a"); a.href = u; a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); };
const date = (s: string) => new Date(s).toLocaleDateString("fr-FR");

export default function Tracabilite({ lots, selected, profile, onClose }: { lots: MapLot[]; selected: MapLot | null; profile: OgeciProfile; onClose: () => void }) {
  const [onglet, setOnglet] = useState<Onglet>("ministere");
  const [data, setData] = useState<Awaited<ReturnType<typeof T.charger>> | null>(null);
  const [erreur, setErreur] = useState(""), [occupe, setOccupe] = useState(""), [msg, setMsg] = useState("");
  const recharger = () => T.charger().then(d => { setData(d); setErreur(""); }).catch(e => setErreur(e.message));
  useEffect(() => { recharger(); }, []);
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(""), 9000); };
  const enCours = useRef(false);
  const run = async (lib: string, f: () => Promise<unknown>) => { if (enCours.current) return; enCours.current = true; setOccupe(lib); try { await f(); await recharger(); } catch (e) { console.error("[traçabilité]", e); flash((e as Error).message); } finally { enCours.current = false; setOccupe(""); } };
  const admin = profile.role === "administrateur";
  const cabs = data?.cabinets || [], doss = data?.dossiers || [];
  const vide = data && !data.ordre;

  return <div className="trace-app" role="dialog" aria-label="Traçabilité des dossiers techniques">
    <header className="trace-head">
      <div><span>Ordre des géomètres-experts · démonstration</span><h1>Traçabilité nationale des dossiers techniques</h1></div>
      <nav>{([["ministere", "Espace Ministère"], ["registre", "Registre national"], ["emettre", "Émettre (cabinet)"], ["ordre", "Tableau de l'Ordre"]] as [Onglet, string][]).map(([k, l]) => <button key={k} className={onglet === k ? "on" : ""} onClick={() => setOnglet(k)}>{l}</button>)}</nav>
      <button className="trace-close" onClick={onClose} aria-label="Fermer">×</button>
    </header>
    <div className="trace-banner">Démonstration. Tableau de l'Ordre : liste officielle des géomètres-experts agréés (édition de janvier 2024). Dossiers, demandeurs, clés et cabinets « DEMO » : fictifs. Les lots proviennent de la carte.</div>
    {erreur && <p className="trace-err">{erreur}</p>}
    {occupe && <p className="trace-busy">{occupe}</p>}
    {msg && <div className="toast">{msg}</div>}
    {vide && !occupe && <section className="trace-card trace-empty"><h2>La démonstration n'est pas encore initialisée</h2><p>Création de la clé de l'Ordre, inscription des 63 géomètres-experts du tableau (édition de janvier 2024) et de 3 cabinets fictifs (dont un suspendu), puis émission de 8 dossiers techniques fictifs sur des lots de la carte.</p>{admin ? <button className="btn" disabled={!lots.length} onClick={() => run("Initialisation…", () => T.initialiser(lots, setOccupe))}>{lots.length ? "Initialiser la démonstration" : "Chargement des lots de la carte…"}</button> : <p className="muted">Un administrateur doit initialiser la démonstration.</p>}</section>}
    {data && !vide && <main className="trace-main">
      {onglet === "ministere" && <Ministere data={data} agent={profile.full_name || profile.email} run={run} />}
      {onglet === "registre" && <Registre cabs={cabs} doss={doss} admin={admin} run={run} />}
      {onglet === "emettre" && <Emettre cabs={cabs} lots={lots} selected={selected} run={run} flash={flash} />}
      {onglet === "ordre" && <Ordre cabs={cabs} doss={doss} admin={admin} run={run} lots={lots} />}
    </main>}
  </div>;
}

// ------------------------------------------------------------ Espace Ministère
function Ministere({ data, agent, run }: { data: Awaited<ReturnType<typeof T.charger>>; agent: string; run: (l: string, f: () => Promise<unknown>) => Promise<void> }) {
  const [code, setCode] = useState(""), [res, setRes] = useState<T.Verif | null>(null), [nomFichier, setNomFichier] = useState(""), [camera, setCamera] = useState(false);
  const video = useRef<HTMLVideoElement>(null), flux = useRef<MediaStream | null>(null);
  const verifier = async (src: { qr?: string; pdf?: Uint8Array }) => setRes(await T.verifier(src, data.ordre, data.cabinets, data.dossiers));
  useEffect(() => { if (res?.dossier) { const d = data.dossiers.find(x => x.id === res.dossier!.id); if (d && d.recu_le !== res.dossier.recu_le) setRes({ ...res, dossier: d }); } }, [data]);
  const fichier = async (f: File) => {
    setNomFichier(f.name); setCode("");
    const octets = new Uint8Array(await f.arrayBuffer());
    if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) return verifier({ pdf: octets });
    const img = await createImageBitmap(f); const cv = document.createElement("canvas"); cv.width = img.width; cv.height = img.height;
    const g = cv.getContext("2d")!; g.drawImage(img, 0, 0); const q = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height);
    if (!q) return setRes({ points: [{ ok: false, libelle: "QR code", detail: "aucun QR code lisible sur cette image" }], verdict: "inconnu" });
    setCode(q.data); verifier({ qr: q.data });
  };
  const arreter = () => { flux.current?.getTracks().forEach(t => t.stop()); flux.current = null; setCamera(false); };
  const scanner = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }); flux.current = s; setCamera(true);
      setTimeout(() => { const v = video.current!; v.srcObject = s; v.play(); const cv = document.createElement("canvas"), g = cv.getContext("2d")!;
        const tick = () => { if (!flux.current) return; if (v.videoWidth) { cv.width = v.videoWidth; cv.height = v.videoHeight; g.drawImage(v, 0, 0); const q = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (q?.data) { arreter(); setNomFichier("caméra"); setCode(q.data); verifier({ qr: q.data }); return; } } requestAnimationFrame(tick); };
        tick(); }, 50);
    } catch { setRes({ points: [{ ok: false, libelle: "Caméra", detail: "caméra indisponible : importez une photo du QR code ou le PDF" }], verdict: "inconnu" }); }
  };
  useEffect(() => arreter, []);
  const d = res?.dossier, c = res?.cabinet;
  return <div className="trace-grid">
    <section className="trace-card">
      <h2>Contrôler un dossier technique reçu</h2>
      <p className="muted">Déposez le PDF reçu, une photo du QR code, ou scannez-le. Le contrôle vérifie la signature du cabinet, son certificat délivré par l'Ordre, son inscription au tableau, l'enregistrement au registre et l'intégrité du fichier.</p>
      <label className="trace-drop" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) fichier(f); }}>
        <input type="file" accept="application/pdf,image/*" onChange={e => { const f = e.target.files?.[0]; if (f) fichier(f); e.target.value = ""; }} />
        <b>Déposer le PDF du dossier ou une photo du QR code</b><span>{nomFichier || "ou cliquer pour choisir un fichier"}</span>
      </label>
      <div className="trace-row"><button className="btn ghost" onClick={camera ? arreter : scanner}>{camera ? "Arrêter la caméra" : "Scanner avec la caméra"}</button></div>
      {camera && <video ref={video} className="trace-video" muted playsInline />}
      <details className="trace-more"><summary>Saisir le contenu du QR code</summary><textarea value={code} onChange={e => setCode(e.target.value)} placeholder="OGECI-DT1.…" /><button className="btn" onClick={() => { setNomFichier(""); verifier({ qr: code }); }}>Vérifier</button></details>
    </section>
    <section className={"trace-card trace-res " + (res?.verdict || "")}>
      {!res ? <p className="muted">Le résultat du contrôle s'affiche ici.</p> : <>
        <div className="trace-verdict"><i>{res.verdict === "authentique" ? "✓" : "✕"}</i><div><b>{res.verdict === "authentique" ? "Dossier authentique" : res.verdict === "refuse" ? "Dossier à refuser" : "Dossier non reconnu"}</b><span>{res.verdict === "authentique" ? "émis par un cabinet de géomètre-expert inscrit à l'Ordre" : res.verdict === "refuse" ? "au moins un contrôle a échoué" : "ce document ne provient pas du registre national"}</span></div></div>
        <ul className="trace-points">{res.points.map((p, k) => <li key={k} className={p.ok === true ? "ok" : p.ok === false ? "ko" : "warn"}><i>{p.ok === true ? "✓" : p.ok === false ? "✕" : "!"}</i><div><b>{p.libelle}</b><span>{p.detail}</span></div></li>)}</ul>
        {d && c && <dl className="trace-dl"><dt>N° de dossier</dt><dd className="mono">{d.numero}</dd><dt>Cabinet</dt><dd>{c.nom} ({c.numero_ordre})</dd><dt>Géomètre-expert</dt><dd>{c.geometre}</dd><dt>Lotissement</dt><dd>{d.lotissement}</dd><dt>Îlot / lot</dt><dd className="mono">{d.ilot} / {d.lot}</dd><dt>Contenance</dt><dd>{Number(d.surface).toLocaleString("fr-FR")} m²</dd><dt>Demandeur</dt><dd>{d.demandeur}</dd><dt>Bornes</dt><dd>{d.bornes.length}</dd><dt>Émis le</dt><dd>{date(d.emis_le)}</dd><dt>Réception</dt><dd>{d.recu_le ? `reçu le ${new Date(d.recu_le).toLocaleString("fr-FR")} par ${d.recu_par}` : "pas encore reçu"}</dd></dl>}
        {d && res.verdict === "authentique" && !d.recu_le && <button className="btn full" onClick={() => run("Enregistrement de la réception…", () => T.marquerRecu(d.id, agent))}>Marquer « reçu par le ministère »</button>}
      </>}
    </section>
  </div>;
}

// ------------------------------------------------------------ Registre national
function Registre({ cabs, doss, admin, run }: { cabs: T.Cabinet[]; doss: T.Dossier[]; admin: boolean; run: (l: string, f: () => Promise<unknown>) => Promise<void> }) {
  const [q, setQ] = useState(""), [cab, setCab] = useState("");
  const parId = useMemo(() => new Map(cabs.map(c => [c.id, c])), [cabs]);
  const liste = doss.filter(d => (!cab || String(d.cabinet_id) === cab) && (!q || `${d.numero} ${d.lot} ${d.ilot} ${d.lotissement} ${d.demandeur} ${parId.get(d.cabinet_id)?.nom}`.toLowerCase().includes(q.toLowerCase())));
  const kpi = [[doss.length, "dossiers émis"], [doss.filter(d => d.recu_le).length, "reçus au ministère"], [doss.filter(d => d.statut === "annule").length, "annulés"], [cabs.filter(c => c.statut === "inscrit").length, "cabinets habilités"]];
  return <section className="trace-card">
    <div className="trace-kpis">{kpi.map(([n, l]) => <div key={l}><b>{n}</b><span>{l}</span></div>)}</div>
    <div className="trace-row"><input className="select" placeholder="Rechercher : n°, lot, îlot, demandeur…" value={q} onChange={e => setQ(e.target.value)} /><select className="select" value={cab} onChange={e => setCab(e.target.value)}><option value="">Tous les cabinets</option>{cabs.map(c => <option key={c.id} value={c.id}>{c.numero_ordre} · {c.nom}</option>)}</select></div>
    <div className="table-wrap trace-table"><table><thead><tr><th>N°</th><th>Cabinet</th><th>Lotissement</th><th>Îlot / lot</th><th>m²</th><th>Demandeur</th><th>Émis</th><th>État</th><th></th></tr></thead><tbody>
      {liste.map(d => <tr key={d.id}><td className="mono">{d.numero}</td><td>{parId.get(d.cabinet_id)?.numero_ordre} · {parId.get(d.cabinet_id)?.nom}</td><td>{d.lotissement}</td><td className="mono">{d.ilot} / {d.lot}</td><td className="num">{Number(d.surface).toLocaleString("fr-FR")}</td><td>{d.demandeur}</td><td>{date(d.emis_le)}</td>
        <td>{d.statut === "annule" ? <span className="tag ko" title={d.motif || ""}>Annulé</span> : d.recu_le ? <span className="tag ok">Reçu</span> : <span className="tag">Valide</span>}</td>
        <td className="trace-acts"><button onClick={() => run("Préparation du PDF…", async () => dl(await T.pdfDuDossier(d.id), `${d.numero}.pdf`))}>PDF</button>
          <button title="Même QR code, demandeur remplacé : pour montrer la détection" onClick={() => run("Fabrication d'une copie falsifiée…", async () => { const c = parId.get(d.cabinet_id)!; dl(await T.copieFalsifiee(d, c), `${d.numero}-FALSIFIE.pdf`); })}>Copie falsifiée</button>
          {admin && d.statut === "valide" && <button onClick={() => { const m = prompt("Motif de l'annulation ?"); if (m) run("Annulation…", () => T.annulerDossier(d.id, m)); }}>Annuler</button>}</td></tr>)}
      {!liste.length && <tr><td colSpan={9} className="muted">Aucun dossier.</td></tr>}
    </tbody></table></div>
  </section>;
}

// ------------------------------------------------------------ Émission par un cabinet
function Emettre({ cabs, lots, selected, run, flash }: { cabs: T.Cabinet[]; lots: MapLot[]; selected: MapLot | null; run: (l: string, f: () => Promise<unknown>) => Promise<void>; flash: (m: string) => void }) {
  const [cabId, setCabId] = useState(String(cabs.find(c => c.numero_ordre === "DEMO-01")?.id || cabs[0]?.id || "")), [ref, setRef] = useState(selected ? `${selected.ilot}/${selected.lot}` : ""), [dem, setDem] = useState("");
  const [fait, setFait] = useState<{ numero: string; pdf: Uint8Array } | null>(null);
  const lot = useMemo(() => { const [i, l] = ref.split("/").map(s => s.trim()); return lots.find(x => x.ilot === i && x.lot === l) || null; }, [ref, lots]);
  const cab = cabs.find(c => String(c.id) === cabId);
  return <div className="trace-grid">
    <section className="trace-card">
      <h2>Émettre un dossier technique certifié</h2>
      <p className="muted">Vue du cabinet : le dossier est enregistré au registre national, signé avec la clé du cabinet et porte un QR code vérifiable par le ministère.</p>
      <label className="trace-field">Cabinet émetteur<select className="select" value={cabId} onChange={e => setCabId(e.target.value)}>{cabs.map(c => <option key={c.id} value={c.id}>{c.numero_ordre} · {c.geometre} · {c.nom}{c.statut !== "inscrit" ? ` (${STATUT[c.statut].toLowerCase()})` : ""}</option>)}</select></label>
      <label className="trace-field">Îlot / lot (ou sélectionnez un lot sur la carte)<input className="select" value={ref} onChange={e => setRef(e.target.value)} placeholder="ex. 153/1247" /></label>
      {lot ? <p className="trace-ok">Lot trouvé : îlot {lot.ilot}, lot {lot.lot}, {lot.area.toLocaleString("fr-FR")} m², {T.bornesDuLot(lot).length} bornes.</p> : ref && <p className="trace-err">Lot introuvable sur la carte.</p>}
      <label className="trace-field">Demandeur<input className="select" value={dem} onChange={e => setDem(e.target.value)} placeholder="Nom et prénoms" /></label>
      {cab && cab.statut !== "inscrit" && <p className="trace-err">Ce cabinet est {STATUT[cab.statut].toLowerCase()} : l'émission sera refusée.</p>}
      <button className="btn full" disabled={!lot || !dem.trim() || !cab} onClick={() => run("Signature et enregistrement…", async () => { try { const r = await T.emettre(cab!, lot!, dem.trim()); setFait({ numero: r.numero, pdf: r.pdf }); } catch (e) { flash((e as Error).message); } })}>Signer et enregistrer</button>
    </section>
    <section className="trace-card">{fait ? <><h2>Dossier {fait.numero} émis</h2><p>Il figure au registre national. Le PDF porte le QR code signé ; son empreinte SHA-256 est conservée par l'Ordre.</p><button className="btn" onClick={() => dl(fait.pdf, `${fait.numero}.pdf`)}>Télécharger le PDF</button></> : <><h2>Chaîne de confiance</h2><ol className="trace-steps"><li><b>L'Ordre</b> inscrit le cabinet et signe son certificat (clé de l'Ordre).</li><li><b>Le cabinet</b> signe chaque dossier avec sa propre clé : numéro, cabinet, îlot, lot, contenance, empreinte du demandeur, date.</li><li><b>Le registre</b> garde le dossier et l'empreinte du PDF émis.</li><li><b>Le ministère</b> contrôle signature, certificat, inscription, registre et intégrité du fichier, puis marque le dossier « reçu ».</li></ol></>}</section>
  </div>;
}

// ------------------------------------------------------------ Tableau de l'Ordre
function Ordre({ cabs, doss, admin, run, lots }: { cabs: T.Cabinet[]; doss: T.Dossier[]; admin: boolean; run: (l: string, f: () => Promise<unknown>) => Promise<void>; lots: MapLot[] }) {
  const [q, setQ] = useState(""), [reg, setReg] = useState("");
  const regions = [...new Set(cabs.map(c => c.ville))].sort();
  const liste = cabs.filter(c => (!reg || c.ville === reg) && (!q || `${c.numero_ordre} ${c.nom} ${c.geometre}`.toLowerCase().includes(q.toLowerCase())));
  return <section className="trace-card">
    <h2>Tableau de l'Ordre des géomètres-experts</h2>
    <p className="muted">63 géomètres-experts agréés (tableau de l'Ordre, édition de janvier 2024) et 3 cabinets fictifs « DEMO ». Seuls les cabinets inscrits peuvent émettre. Une suspension ou une radiation est immédiatement visible du ministère, y compris sur les dossiers déjà émis.</p>
    <div className="trace-row"><input className="select" placeholder="Rechercher : nom, cabinet, n°…" value={q} onChange={e => setQ(e.target.value)} /><select className="select" value={reg} onChange={e => setReg(e.target.value)}><option value="">Toutes les régions</option>{regions.map(r => <option key={r}>{r}</option>)}</select></div>
    <div className="table-wrap trace-table"><table><thead><tr><th>N°</th><th>Géomètre-expert</th><th>Cabinet</th><th>Région</th><th>Dossiers</th><th>Statut</th>{admin && <th></th>}</tr></thead><tbody>
      {liste.map(c => <tr key={c.id}><td className="mono">{c.numero_ordre}</td><td>{c.geometre}</td><td>{c.nom}</td><td>{c.ville}</td><td className="num">{doss.filter(d => d.cabinet_id === c.id).length}</td><td><span className={"tag " + (c.statut === "inscrit" ? "ok" : "ko")}>{STATUT[c.statut]}</span></td>
        {admin && <td><select className="select" value={c.statut} onChange={e => run("Mise à jour du tableau…", () => T.changerStatutCabinet(c.id, e.target.value as T.Cabinet["statut"]))}>{Object.entries(STATUT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>}</tr>)}
    </tbody></table></div>
    {admin && <div className="trace-row"><button className="btn ghost" disabled={!lots.length} onClick={() => { if (confirm("Recréer toute la démonstration ? Les dossiers fictifs actuels seront effacés.")) run("Réinitialisation…", () => T.initialiser(lots)); }}>Réinitialiser la démonstration</button></div>}
  </section>;
}
