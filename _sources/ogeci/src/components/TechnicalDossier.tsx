"use client";

import { useEffect, useMemo, useState } from "react";

type Lot={id:string;ilot:string;lot:string;area:number;landUse:string;operation:string;approved:string;centroid:[number,number];latLngs:[number,number][]};
type Form={centre:string;livre:string;demandeur:string;lotissement:string;cedant:string;cabinet:string;dateBornage:string;dateConsultation:string;section:string;titreFoncier:string;dossierCadastre:string;ville:string};
type Vertex={name:string;x:number;y:number;distance:number;angle:number;gisement:number};
const fmt=(n:number,d=3)=>new Intl.NumberFormat("fr-FR",{minimumFractionDigits:d,maximumFractionDigits:d}).format(n);

function toUtm(lat:number,lon:number){
  const a=6378137,e=0.0818191908426,k=.9996,rad=Math.PI/180,zone=Math.floor((lon+180)/6)+1,lon0=(zone*6-183)*rad;
  const p=lat*rad,l=lon*rad,n=a/Math.sqrt(1-e*e*Math.sin(p)**2),t=Math.tan(p)**2,c=e*e/(1-e*e)*Math.cos(p)**2,A=Math.cos(p)*(l-lon0);
  const m=a*((1-e*e/4-3*e**4/64-5*e**6/256)*p-(3*e*e/8+3*e**4/32+45*e**6/1024)*Math.sin(2*p)+(15*e**4/256+45*e**6/1024)*Math.sin(4*p)-(35*e**6/3072)*Math.sin(6*p));
  const x=k*n*(A+(1-t+c)*A**3/6+(5-18*t+t*t+72*c-58*e*e/(1-e*e))*A**5/120)+500000;
  let y=k*(m+n*Math.tan(p)*(A*A/2+(5-t+9*c+4*c*c)*A**4/24+(61-58*t+t*t+600*c-330*e*e/(1-e*e))*A**6/720));if(lat<0)y+=10000000;
  return{x,y};
}

export default function TechnicalDossier({lot,onClose}:{lot:Lot;onClose:()=>void}){
  const [showForm,setShowForm]=useState(true);
  const [form,setForm]=useState<Form>({centre:"CENTRE DE DÉMONSTRATION",livre:"LIVRE FONCIER DE DÉMONSTRATION",demandeur:"",lotissement:"LOTISSEMENT DE DÉMONSTRATION",cedant:"",cabinet:"CABINET AUTORISÉ",dateBornage:"",dateConsultation:new Date().toISOString().slice(0,10),section:"",titreFoncier:"",dossierCadastre:"",ville:""});
  useEffect(()=>{const old=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{document.body.style.overflow=old}},[]);
  const change=(key:keyof Form,value:string)=>setForm(f=>({...f,[key]:value}));
  const vertices=useMemo<Vertex[]>(()=>{
    const raw=lot.latLngs.slice(0,-1).slice(0,24).map(([lat,lon],i)=>({name:`B${i+1}`,...toUtm(lat,lon)}));
    return raw.map((p,i)=>{const next=raw[(i+1)%raw.length]||p,prev=raw[(i-1+raw.length)%raw.length]||p;const distance=Math.hypot(next.x-p.x,next.y-p.y),gisement=(Math.atan2(next.x-p.x,next.y-p.y)*200/Math.PI+400)%400;let angle=Math.abs((Math.atan2(prev.x-p.x,prev.y-p.y)-Math.atan2(next.x-p.x,next.y-p.y))*200/Math.PI);if(angle>200)angle=400-angle;return{...p,distance,gisement,angle}});
  },[lot]);
  const plan=useMemo(()=>{if(!vertices.length)return"";const xs=vertices.map(p=>p.x),ys=vertices.map(p=>p.y),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys),w=maxX-minX||1,h=maxY-minY||1;return vertices.map(p=>`${95+(p.x-minX)/w*410},${325-(p.y-minY)/h*235}`).join(" ")},[vertices]);
  const field=(label:string,key:keyof Form)=><label><span>{label}</span><input value={form[key]} onChange={e=>change(key,e.target.value)}/></label>;
  const date=(v:string)=>v?new Date(`${v}T00:00:00`).toLocaleDateString("fr-FR"):"……………………";
  const areaHa=Math.floor(lot.area/10000),areaA=Math.floor((lot.area-areaHa*10000)/100),areaCa=Math.round(lot.area%100);

  return <div className="dossier-overlay">
    <div className="dossier-toolbar"><div><strong>Dossier technique de morcellement</strong><span className="mono">Îlot {lot.ilot} · Lot {lot.lot} · 5 feuillets</span></div><div className="dossier-actions"><button className="btn ghost" onClick={()=>setShowForm(v=>!v)}>{showForm?"Masquer":"Afficher"} les informations</button><button className="btn" onClick={()=>window.print()}>Imprimer / PDF</button><button className="btn ghost" onClick={onClose}>Fermer</button></div></div>
    {showForm&&<form className="dossier-form" onSubmit={e=>e.preventDefault()}>{field("Centre", "centre")}{field("Livre foncier", "livre")}<label><span>Îlot</span><input value={lot.ilot} readOnly/></label><label><span>Lot</span><input value={lot.lot} readOnly/></label>{field("Demandeur", "demandeur")}{field("Lotissement", "lotissement")}{field("Cédant", "cedant")}{field("Cabinet", "cabinet")}{field("Date de bornage", "dateBornage")}{field("Date de consultation", "dateConsultation")}{field("Section", "section")}{field("Morcellement du TF", "titreFoncier")}{field("N° dossier cadastral", "dossierCadastre")}{field("Ville de signature", "ville")}</form>}
    <div className="dossier-pages legacy-dossier">
      <section className="a4 legacy-cover"><LegacyHeader form={form}/><div className="legacy-cover-body"><div className="legacy-emblem"><img src="/ogeci/logo-ogeci.png" alt="Logo OGECI"/></div><h1>DOSSIER TECHNIQUE<br/>DE MORCELLEMENT</h1><div className="legacy-identity"><p><b>CENTRE :</b> {form.centre||"—"}</p><p><b>ÎLOT :</b> {lot.ilot}</p><p><b>LOT :</b> {lot.lot}</p><p><b>DEMANDEUR :</b> {form.demandeur||"………………………………………………………………"}</p></div></div><LegacyFooter page="DOSSIER" lot={lot}/></section>

      <section className="a4 legacy-sheet"><LegacyHeader form={form}/><h1 className="legacy-title">RAPPORT DU GÉOMÈTRE</h1><InfoGrid form={form} lot={lot}/><h2 className="legacy-subtitle">DOCUMENTS DE BASE UTILISÉS</h2><div className="legacy-report-grid"><div><h3>CADASTRE</h3><p>N° de la section du plan : <b>{form.section||"……………………"}</b></p><p>N° du dossier : <b>{form.dossierCadastre||"……………………"}</b></p></div><div><h3>SERVICE DE LA TOPOGRAPHIE</h3><p>Projet : <b>Néant</b></p><p>N° du dossier : <b>Néant</b></p></div><div><h3>BNETD</h3><p>Document utilisé : <b>Néant</b></p></div><div><h3>GÉOMÈTRE PRIVÉ</h3><p>Nom du cabinet : <b>{form.cabinet||"—"}</b></p><p>Document utilisé : <b>Néant</b></p></div></div><p className="legacy-system">LES COORDONNÉES SONT CELLES DU SYSTÈME WGS84 / UTM ZONE 30N</p><h2 className="legacy-subtitle">COORDONNÉES DES SOMMETS DE L’ÎLOT UTILISÉ OU POLYGONATION</h2><p className="legacy-center"><b>ÎLOT N° {lot.ilot}</b></p><CoordTable vertices={vertices}/><LegacyFooter page="RAPPORT" lot={lot}/></section>

      <section className="a4 legacy-sheet"><LegacyHeader form={form}/><InfoGrid form={form} lot={lot} compact/><h1 className="legacy-title">CALCUL RETOUR</h1><div className="surface-return"><b>CALCUL DE SURFACE</b><span>ÎLOT : {lot.ilot} &nbsp; LOT : {lot.lot}</span><strong>SURFACE : {fmt(lot.area)} m²</strong><span>{String(areaHa).padStart(2,"0")} Ha &nbsp; {String(areaA).padStart(2,"0")} A &nbsp; {String(areaCa).padStart(2,"0")} Ca</span></div><table className="legacy-table return-table"><thead><tr><th>POINT</th><th>BORNE</th><th>X</th><th>Y</th><th>ANGLES</th><th>DISTANCES</th><th>GISEMENTS</th></tr></thead><tbody>{vertices.map((v,i)=><tr key={v.name}><td>{3800+i}</td><td>{v.name}</td><td>{fmt(v.x)}</td><td>{fmt(v.y)}</td><td>{fmt(v.angle)}</td><td>{fmt(v.distance)}</td><td>{fmt(v.gisement)}</td></tr>)}</tbody></table><p className="legacy-certification">Calcul établi à partir de la géométrie numérique du lot sélectionné. Contrôle terrain et validation par le géomètre-expert requis.</p><LegacySignature form={form}/><LegacyFooter page="CALCUL RETOUR" lot={lot}/></section>

      <section className="a4 legacy-sheet"><LegacyHeader form={form}/><InfoGrid form={form} lot={lot} compact/><h1 className="legacy-title">TABLEAU DE COORDONNÉES</h1><table className="legacy-table coord-main"><thead><tr><th>Bornes</th><th>X</th><th>Y</th><th>Observations</th></tr></thead><tbody>{vertices.map(v=><tr key={v.name}><td>{v.name}</td><td>{fmt(v.x)}</td><td>{fmt(v.y)}</td><td></td></tr>)}</tbody></table><div className="surface-box">SUPERFICIE : {fmt(lot.area)} m²</div><LegacySignature form={form}/><LegacyFooter page="TABLEAU" lot={lot}/></section>

      <section className="a4 legacy-plan"><LegacyHeader form={form}/><h1 className="legacy-title">PLAN DE MORCELLEMENT</h1><div className="plan-frame"><svg viewBox="0 0 600 390" aria-label={`Plan du lot ${lot.lot}`}><polygon points={plan}/>{vertices.map((v,i)=>{const point=plan.split(" ")[i]?.split(",");return point?<g key={v.name}><circle cx={point[0]} cy={point[1]} r="4"/><text x={Number(point[0])+8} y={Number(point[1])-7}>{v.name}</text></g>:null})}<text x="300" y="185" className="lot-label">LOT {lot.lot}</text><text x="300" y="209" className="area-label">{fmt(lot.area)} m²</text><path d="M535 42v68m-11-48 11-20 11 20"/><text x="530" y="32" className="north">N</text></svg></div><div className="plan-legend"><p><b>Lot :</b> {lot.lot}</p><p><b>Îlot :</b> {lot.ilot}</p><p><b>Lotissement :</b> {form.lotissement}</p><p><b>Échelle :</b> graphique</p><p><b>Surface :</b> {fmt(lot.area)} m²</p><p><b>Cabinet :</b> {form.cabinet}</p></div><p className="legacy-certification">Calque automatiquement adapté à la géométrie SIG du lot. Les limites opposables sont celles validées sur le terrain et par l’administration compétente.</p><LegacyFooter page="CALQUE" lot={lot}/></section>
    </div>
  </div>;
}

function LegacyHeader({form}:{form:Form}){return <div className="legacy-header"><div><b>MINISTÈRE DE L’ÉCONOMIE<br/>ET DES FINANCES</b><span>DIRECTION GÉNÉRALE DES IMPÔTS<br/>DIRECTION DU CADASTRE</span></div><div><b>RÉPUBLIQUE DE CÔTE D’IVOIRE</b><span>Union · Discipline · Travail</span></div></div>}
function InfoGrid({form,lot,compact=false}:{form:Form;lot:Lot;compact?:boolean}){return <div className={`legacy-info ${compact?"compact":""}`}><span>Livre Foncier</span><b>{form.livre||"—"}</b><span>Centre</span><b>{form.centre||"—"}</b><span>Lotissement</span><b>{form.lotissement||"—"}</b><span>Îlot / Lot</span><b>{lot.ilot} / {lot.lot}</b><span>Morcellement de TF</span><b>{form.titreFoncier||"—"}</b><span>Section</span><b>{form.section||"—"}</b>{!compact&&<><span>Date du bornage terrain</span><b>{form.dateBornage?new Date(`${form.dateBornage}T00:00:00`).toLocaleDateString("fr-FR"):"—"}</b><span>Consultation cadastrale</span><b>{form.dateConsultation?new Date(`${form.dateConsultation}T00:00:00`).toLocaleDateString("fr-FR"):"—"}</b></>}</div>}
function CoordTable({vertices}:{vertices:Vertex[]}){return <table className="legacy-table compact-table"><thead><tr><th>Bornes</th><th>X</th><th>Y</th></tr></thead><tbody>{vertices.slice(0,12).map(v=><tr key={v.name}><td>{v.name}</td><td>{fmt(v.x)}</td><td>{fmt(v.y)}</td></tr>)}</tbody></table>}
function LegacySignature({form}:{form:Form}){return <div className="legacy-signature">Fait à {form.ville||"…………………"}, le ………………………<br/><br/><b>LE GÉOMÈTRE-EXPERT</b><br/><br/><br/>{form.cabinet}</div>}
function LegacyFooter({page,lot}:{page:string;lot:Lot}){return <div className="legacy-footer"><span>Îlot {lot.ilot} — Lot {lot.lot}</span><b>{page}</b><span>Document de démonstration à valider</span></div>}
