"use client";

import { useMemo, useState } from "react";

type Section="overview"|"affaires"|"planning"|"documents"|"facturation"|"terrain"|"clients";

const affairs=[
  {ref:"DEMO-001",client:"Client de démonstration A",mission:"Bornage contradictoire",localite:"Zone A",progress:72,status:"En cours",due:"À définir",amount:0},
  {ref:"DEMO-002",client:"Client de démonstration B",mission:"Division parcellaire",localite:"Zone B",progress:45,status:"Terrain",due:"À définir",amount:0},
  {ref:"DEMO-003",client:"Client de démonstration C",mission:"Implantation",localite:"Zone C",progress:90,status:"À valider",due:"À définir",amount:0},
  {ref:"DEMO-004",client:"Client de démonstration D",mission:"Copropriété",localite:"Zone D",progress:30,status:"En étude",due:"À définir",amount:0},
  {ref:"DEMO-005",client:"Client de démonstration E",mission:"Expertise foncière",localite:"Zone E",progress:100,status:"Livré",due:"À définir",amount:0},
];

const money=(_n:number)=>"Donnée masquée";

export default function CabinetModule({onClose}:{onClose:()=>void}){
  const [section,setSection]=useState<Section>("overview");
  const [search,setSearch]=useState("");
  const [toast,setToast]=useState("");
  const [selected,setSelected]=useState(affairs[0]);
  const notify=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(""),2200)};
  const filtered=useMemo(()=>affairs.filter(a=>`${a.ref} ${a.client} ${a.mission} ${a.localite}`.toLowerCase().includes(search.toLowerCase())),[search]);
  const nav:[Section,string,string][]=[
    ["overview","▦","Vue d’ensemble"],["affaires","▤","Affaires"],["planning","□","Planning & temps"],
    ["documents","▱","Documents GED"],["facturation","₣","Devis & factures"],["terrain","⌖","Terrain"],["clients","◎","Clients & tiers"]
  ];
  const title=nav.find(n=>n[0]===section)?.[2];

  return <div className="cabinet-app">
    <aside className="cabinet-nav">
      <div className="cabinet-brand"><i><img src="/ogeci/logo-ogeci.png" alt="Logo OGECI"/></i><div><strong>OGECI Pro</strong><span>Gestion de cabinet</span></div></div>
      <nav aria-label="Modules du cabinet">{nav.map(([id,icon,label])=><button key={id} className={section===id?"active":""} onClick={()=>setSection(id)}><b>{icon}</b>{label}</button>)}</nav>
      <div className="cabinet-compliance"><span>Conformité</span><strong>Journal & droits actifs</strong><small>Traçabilité des opérations</small></div>
      <button className="cabinet-back" onClick={onClose}>← Retour au géoportail</button>
    </aside>

    <main className="cabinet-main">
      <header className="cabinet-topbar"><div><span>Cabinet de démonstration</span><h1>{title}</h1></div><div className="cabinet-top-actions"><label>⌕<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Rechercher une affaire, un client…"/></label><button onClick={()=>notify("Nouvelle affaire préparée.")}>＋ Nouvelle affaire</button><i aria-label="Profil utilisateur">UD</i></div></header>

      <div className="cabinet-content">
        {section==="overview"&&<>
          <section className="cabinet-welcome"><div><span>Version publique de démonstration</span><h2>Bonjour, voici l’activité du cabinet.</h2><p>Les informations affichées sont fictives et anonymisées.</p></div><button onClick={()=>setSection("planning")}>Voir le planning →</button></section>
          <section className="cabinet-kpis">
            <article><i className="green">▤</i><div><span>Affaires actives</span><strong>38</strong><small>+5 ce mois</small></div></article>
            <article><i className="orange">◷</i><div><span>À échéance</span><strong>7</strong><small>3 urgentes</small></div></article>
            <article><i className="blue">₣</i><div><span>Données financières</span><strong>Masquées</strong><small>Version publique</small></div></article>
            <article><i className="purple">◉</i><div><span>Taux de charge</span><strong>82%</strong><small>Équipe cette semaine</small></div></article>
          </section>
          <section className="cabinet-grid">
            <article className="cabinet-panel affairs-panel"><div className="panel-head"><div><span>Portefeuille</span><h3>Affaires prioritaires</h3></div><button onClick={()=>setSection("affaires")}>Tout afficher</button></div><AffairTable rows={filtered.slice(0,4)} onSelect={a=>{setSelected(a);setSection("affaires")}}/></article>
            <article className="cabinet-panel deadline-panel"><div className="panel-head"><div><span>Agenda</span><h3>Prochaines échéances</h3></div></div>{[["À définir","Validation d’un plan","Client de démonstration A"],["À définir","Réunion de bornage","Client de démonstration B"],["À définir","Relevé terrain","Client de démonstration C"],["À définir","Dépôt d’un procès-verbal","Dossier de démonstration"]].map((e,i)=><div className="deadline" key={e[1]}><b className={i===0?"urgent":""}>{e[0]}</b><div><strong>{e[1]}</strong><span>{e[2]}</span></div></div>)}</article>
          </section>
          <section className="cabinet-grid lower"><article className="cabinet-panel"><div className="panel-head"><div><span>Pilotage</span><h3>Production mensuelle</h3></div><b className="trend">+14,8%</b></div><div className="mini-bars">{[42,58,50,71,64,83,76,91,68,80,88,74].map((h,i)=><i key={i} style={{height:`${h}%`}}><span>{["S","O","N","D","J","F","M","A","M","J","J","A"][i]}</span></i>)}</div></article><article className="cabinet-panel"><div className="panel-head"><div><span>Qualité</span><h3>Suivi réglementaire</h3></div></div><div className="compliance-list"><p><span>PV de bornage archivés</span><b>96%</b></p><p><span>Dossiers avec piste d’audit</span><b>100%</b></p><p><span>Documents signés</span><b>87%</b></p></div></article></section>
        </>}

        {section==="affaires"&&<section className="cabinet-grid affair-view"><article className="cabinet-panel"><div className="panel-head"><div><span>Dossiers fictifs</span><h3>Registre des affaires</h3></div><button onClick={()=>notify("Filtres ouverts.")}>Filtres</button></div><AffairTable rows={filtered} onSelect={setSelected}/></article><article className="cabinet-panel affair-sheet"><span className="eyebrow">{selected.ref}</span><h2>{selected.mission}</h2><p>{selected.client} · {selected.localite}</p><div className="progress"><i><em style={{width:`${selected.progress}%`}}/></i><b>{selected.progress}%</b></div><dl><dt>Statut</dt><dd>{selected.status}</dd><dt>Échéance</dt><dd>{selected.due}</dd><dt>Montant estimé</dt><dd>{money(selected.amount)}</dd><dt>Chef de projet</dt><dd>Utilisateur autorisé</dd><dt>Parcelles liées</dt><dd>Aucune donnée réelle</dd></dl><button onClick={()=>notify("Dossier complet ouvert.")}>Ouvrir le dossier</button><button className="secondary" onClick={()=>notify("Ajout de document prêt.")}>Ajouter un document</button></article></section>}

        {section==="planning"&&<GenericWorkspace title="Planning & suivi du temps" subtitle="Planning fictif de démonstration" items={["Collaborateur 1 — Mission A","Collaborateur 2 — Mission B","Collaborateur 3 — Mission C","Collaborateur 4 — Mission D"]} action="Planifier une intervention" notify={notify}/>} 
        {section==="documents"&&<GenericWorkspace title="Gestion électronique des documents" subtitle="Aucun document réel publié" items={["Plans & livrables","Procès-verbaux de bornage","Relevés terrain","Courriers & attestations"]} action="Déposer des fichiers" notify={notify}/>} 
        {section==="facturation"&&<GenericWorkspace title="Devis & facturation" subtitle="Données financières masquées dans la version publique" items={["Devis de démonstration","Factures de démonstration","Règlements de démonstration","Historique masqué"]} action="Créer un devis" notify={notify}/>} 
        {section==="terrain"&&<GenericWorkspace title="Interventions terrain" subtitle="Mode mobile et synchronisation des relevés" items={["Mission terrain A","Mission terrain B","Mission terrain C","Mission terrain D"]} action="Préparer une mission" notify={notify}/>} 
        {section==="clients"&&<GenericWorkspace title="Clients & tiers" subtitle="Données clients anonymisées" items={["Client de démonstration A","Client de démonstration B","Client de démonstration C","Client de démonstration D"]} action="Nouveau client" notify={notify}/>} 
      </div>
    </main>
    {toast&&<div className="toast" role="status">{toast}</div>}
  </div>;
}

function AffairTable({rows,onSelect}:{rows:typeof affairs,onSelect:(a:typeof affairs[number])=>void}){
  return <div className="cabinet-table"><table><thead><tr><th>Référence</th><th>Client / mission</th><th>Localité</th><th>Avancement</th><th>Échéance</th></tr></thead><tbody>{rows.map(a=><tr key={a.ref} onClick={()=>onSelect(a)}><td><b>{a.ref}</b><span>{a.status}</span></td><td><strong>{a.client}</strong><span>{a.mission}</span></td><td>{a.localite}</td><td><div className="table-progress"><i><em style={{width:`${a.progress}%`}}/></i><b>{a.progress}%</b></div></td><td>{a.due}</td></tr>)}</tbody></table></div>;
}

function GenericWorkspace({title,subtitle,items,action,notify}:{title:string,subtitle:string,items:string[],action:string,notify:(s:string)=>void}){
  return <section className="generic-workspace"><div className="workspace-hero"><div><span>Module métier</span><h2>{title}</h2><p>{subtitle}</p></div><button onClick={()=>notify(`${action} : formulaire prêt.`)}>＋ {action}</button></div><div className="workspace-cards">{items.map((item,i)=><article key={item}><i>{["▤","◷","✓","↗"][i]}</i><strong>{item}</strong><span>{i%2?"Mis à jour hier":"Mis à jour aujourd’hui"}</span><button onClick={()=>notify(`${item} ouvert.`)}>Consulter →</button></article>)}</div><div className="workspace-note"><b>Intégration progressive</b><p>Ce module est prêt pour le raccordement à PostgreSQL/PostGIS, au stockage documentaire et aux services métier du cabinet.</p></div></section>;
}
