"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import type { MapLot } from "../lib/domain";

type ReportKind="certificate"|"expertise";
type Form={reference:string;titleNumber:string;requester:string;owner:string;surveyor:string;office:string;phone:string;visitDate:string;issueDate:string;north:string;south:string;east:string;west:string;referenceDocs:string;observations:string;workDone:string;results:string;conclusion:string};

const today=()=>new Date().toISOString().slice(0,10);
const dateLabel=(value:string)=>value?new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR",{day:"2-digit",month:"long",year:"numeric"}):"……………………";
const fmt=(value:number)=>new Intl.NumberFormat("fr-FR",{maximumFractionDigits:2}).format(value);

export default function LandReport({kind,lot,onClose}:{kind:ReportKind;lot:MapLot;onClose:()=>void}){
  const [showForm,setShowForm]=useState(true);
  const [form,setForm]=useState<Form>(()=>({
    reference:`${new Date().getFullYear()}/${lot.reference}`,
    titleNumber:"",
    requester:"",
    owner:"",
    surveyor:"Géomètre-expert agréé OGECI",
    office:"Cabinet de géomètre-expert",
    phone:"",
    visitDate:today(),
    issueDate:today(),
    north:"À renseigner après reconnaissance contradictoire",
    south:"À renseigner après reconnaissance contradictoire",
    east:"À renseigner après reconnaissance contradictoire",
    west:"À renseigner après reconnaissance contradictoire",
    referenceDocs:"Extrait topographique\nPlan cadastral ou plan de lotissement\nTitre foncier / arrêté de concession définitive",
    observations:"Terrain à décrire après la visite et le levé topographique.",
    workDone:"Recherche des documents de référence\nReconnaissance et rattachement du lot\nLevé des limites et des occupations\nContrôle de la géométrie et des superficies",
    results:"Consigner ici les constats, écarts, empiètements éventuels et superficies mesurées.",
    conclusion:"Les observations et résultats ci-dessus sont établis sous réserve du contrôle des pièces foncières et de la validation du géomètre-expert signataire."
  }));
  useEffect(()=>{const previous=document.body.style.overflow;document.body.style.overflow="hidden";return()=>{document.body.style.overflow=previous}},[]);
  const change=(key:keyof Form,value:string)=>setForm(current=>({...current,[key]:value}));
  const plan=useMemo(()=>{
    const points=lot.latLngs.slice(0,-1).length>=3?lot.latLngs.slice(0,-1):lot.latLngs;
    if(!points.length)return"";
    const lats=points.map(([lat])=>lat),lons=points.map(([,lon])=>lon),minLat=Math.min(...lats),maxLat=Math.max(...lats),minLon=Math.min(...lons),maxLon=Math.max(...lons),width=maxLon-minLon||1,height=maxLat-minLat||1;
    return points.map(([lat,lon])=>`${70+(lon-minLon)/width*560},${310-(lat-minLat)/height*230}`).join(" ");
  },[lot.latLngs]);
  const input=(label:string,key:keyof Form)=><label><span>{label}</span><input value={form[key]} onChange={event=>change(key,event.target.value)}/></label>;
  const textarea=(label:string,key:keyof Form)=><label className="wide"><span>{label}</span><textarea value={form[key]} onChange={event=>change(key,event.target.value)}/></label>;
  const title=kind==="certificate"?"Certificat de localisation":"Expertise foncière";

  return <div className="dossier-overlay land-report-overlay">
    <div className="dossier-toolbar"><div><strong>{title}</strong><span className="mono">Lot {lot.lot} · Îlot {lot.ilot} · modèle OGECI imprimable</span></div><div className="dossier-actions"><button className="btn ghost" onClick={()=>setShowForm(value=>!value)}>{showForm?"Masquer":"Afficher"} les informations</button><button className="btn" onClick={()=>window.print()}>Imprimer / PDF</button><button className="btn ghost" onClick={onClose}>Fermer</button></div></div>
    {showForm&&<form className="dossier-form land-report-form" onSubmit={event=>event.preventDefault()}>{input("Référence du rapport","reference")}{input("Titre foncier n°","titleNumber")}{input("Demandeur","requester")}{input("Propriétaire","owner")}{input("Géomètre-expert","surveyor")}{input("Cabinet","office")}{input("Téléphone","phone")}{input("Date de visite","visitDate")}{input("Date du rapport","issueDate")}{input("Limite nord","north")}{input("Limite sud","south")}{input("Limite est","east")}{input("Limite ouest","west")}{textarea("Documents de référence","referenceDocs")}{textarea("Observations","observations")}{textarea("Travaux effectués","workDone")}{textarea("Résultats","results")}{textarea("Conclusion","conclusion")}</form>}
    <div className="dossier-pages land-report-pages">
      {kind==="certificate"?<CertificatePages lot={lot} form={form} plan={plan}/>:<ExpertisePages lot={lot} form={form} plan={plan}/>} 
    </div>
  </div>;
}

function ReportHeader({form}:{form:Form}){return <><div className="land-report-head"><Image src="/ogeci/logo-ogeci.png" alt="Logo OGECI" width={112} height={112}/><div><b>ORDRE DES GÉOMÈTRES-EXPERTS<br/>DE CÔTE D’IVOIRE</b><span>{form.office}<br/>{form.phone}</span></div></div><div className="land-report-ref">Réf. {form.reference}</div></>}
function ReportTitle({children}:{children:ReactNode}){return <h1 className="land-report-title">{children}</h1>}
function Signature({form}:{form:Form}){return <div className="land-report-signature">Fait à Abidjan, le {dateLabel(form.issueDate)}<br/><br/><b>LE GÉOMÈTRE-EXPERT AGRÉÉ</b><br/><br/><br/>{form.surveyor}</div>}
function Plan({lot,plan}:{lot:MapLot;plan:string}){return <svg className="land-report-plan" viewBox="0 0 700 370" aria-label={`Plan du lot ${lot.lot}`}><polygon points={plan}/><text x="350" y="175">LOT {lot.lot}</text><text x="350" y="202" className="area">{fmt(lot.area)} m²</text><path d="M640 40v70m-12-48 12-22 12 22"/><text x="640" y="28" className="north">N</text></svg>}
function Lines({value}:{value:string}){return <ul className="land-report-list">{value.split(/\n+/).filter(Boolean).map((line,index)=><li key={`${line}-${index}`}>{line}</li>)}</ul>}

function CertificatePages({lot,form,plan}:{lot:MapLot;form:Form;plan:string}){
  return <>
    <section className="a4 land-report-page"><ReportHeader form={form}/><ReportTitle>CERTIFICAT DE LOCALISATION<br/>PORTANT SUR LE LOT {lot.lot} ÎLOT {lot.ilot}{form.titleNumber&&<> TITRE FONCIER N° {form.titleNumber}</>}<br/>DE {lot.locality}</ReportTitle><p>En application de la réglementation foncière en vigueur et à la demande de <b>{form.requester||"……………………"}</b>, nous, <b>{form.surveyor}</b>, nous sommes rendus le {dateLabel(form.visitDate)} à {lot.locality}, dans le but de relever les éléments planimétriques nécessaires à l’établissement du présent certificat.</p><h2>LOCALISATION DU LOT</h2><p>D’une contenance SIG de <b>{fmt(lot.area)} m²</b>, le lot {lot.lot} de l’îlot {lot.ilot} est situé à <b>{lot.locality}</b>. Son occupation est indiquée comme suit : <b>{lot.landUse}</b>.</p><p>Il est limité :</p><ul><li>au Nord par {form.north};</li><li>au Sud par {form.south};</li><li>à l’Est par {form.east};</li><li>à l’Ouest par {form.west}.</li></ul><h2>RÉFÉRENCE FONCIÈRE</h2><p>Référence parcellaire : <b>{lot.reference}</b>{form.titleNumber&&<> — Titre foncier n° <b>{form.titleNumber}</b></>}.</p><p>Propriétaire ou détenteur déclaré : <b>{form.owner||"……………………"}</b>.</p><div className="land-report-note">Document préparatoire généré depuis la fiche SIG. Les mentions opposables doivent être contrôlées sur les pièces originales.</div></section>
    <section className="a4 land-report-page"><ReportHeader form={form}/><h2>ÉLÉMENTS DU LEVÉ TOPOGRAPHIQUE</h2><p className="preline">{form.observations}</p><h2>DOCUMENTS DE RÉFÉRENCE</h2><Lines value={form.referenceDocs}/><h2>COEFFICIENT D’OCCUPATION DU SOL</h2><table className="land-report-table"><tbody><tr><th>Superficie enregistrée dans la base SIG</th><td>{fmt(lot.area)} m²</td></tr><tr><th>Superficie obtenue après levé</th><td>…………………… m²</td></tr><tr><th>Superficie bâtie</th><td>…………………… m²</td></tr><tr><th>Coefficient d’occupation bâti</th><td>…………………… %</td></tr><tr><th>Coefficient d’occupation non bâti</th><td>…………………… %</td></tr></tbody></table><h2>CONCLUSION</h2><p className="preline">{form.conclusion}</p><Signature form={form}/></section>
    <section className="a4 land-report-page"><ReportHeader form={form}/><ReportTitle>ANNEXE<br/>IDENTIFICATION DU LOT</ReportTitle><Plan lot={lot} plan={plan}/><div className="land-report-legend"><span><b>Lot</b>{lot.lot}</span><span><b>Îlot</b>{lot.ilot}</span><span><b>Localité</b>{lot.locality}</span><span><b>Surface SIG</b>{fmt(lot.area)} m²</span><span><b>Référence</b>{lot.reference}</span><span><b>Système</b>WGS 84 / UTM 30N</span></div><p className="land-report-note">Plan automatiquement adapté à la géométrie du lot. Contrôle terrain et validation du géomètre-expert requis.</p></section>
  </>;
}

function ExpertisePages({lot,form,plan}:{lot:MapLot;form:Form;plan:string}){
  return <>
    <section className="a4 land-report-page"><ReportHeader form={form}/><ReportTitle>EXPERTISE FONCIÈRE PORTANT SUR LE LOT {lot.lot} ÎLOT {lot.ilot}<br/>{lot.locality}</ReportTitle><h2>OBJET</h2><p>À la demande de <b>{form.requester||"……………………"}</b>, nous, <b>{form.surveyor}</b>, nous sommes rendus le {dateLabel(form.visitDate)} à {lot.locality}, afin de procéder à une expertise foncière concernant le lot {lot.lot} de l’îlot {lot.ilot}, déclaré appartenir à <b>{form.owner||"……………………"}</b>.</p><p className="preline">{form.observations}</p><h2>DOCUMENTS DE RÉFÉRENCE SERVANT DE BASE AU LEVÉ</h2><Lines value={form.referenceDocs}/><h2>TRAVAUX EFFECTUÉS</h2><Lines value={form.workDone}/><div className="land-report-note">Référence SIG : {lot.reference} · Superficie : {fmt(lot.area)} m² · Opération : {lot.operation}</div></section>
    <section className="a4 land-report-page"><ReportHeader form={form}/><h2>RAPPORT SUR LA CONDUITE DES TRAVAUX</h2><p>La géométrie numérique, les documents communiqués et les éléments relevés sur le terrain ont été rapprochés afin d’identifier les limites, occupations et écarts éventuels.</p><h2>RÉSULTATS</h2><p className="preline">{form.results}</p><h2>CONCLUSION</h2><p className="preline">{form.conclusion}</p><Signature form={form}/></section>
    <section className="a4 land-report-page"><ReportHeader form={form}/><ReportTitle>PLAN ANNEXÉ À L’EXPERTISE</ReportTitle><Plan lot={lot} plan={plan}/><div className="land-report-legend"><span><b>Lot</b>{lot.lot}</span><span><b>Îlot</b>{lot.ilot}</span><span><b>Localité</b>{lot.locality}</span><span><b>Surface SIG</b>{fmt(lot.area)} m²</span></div><p className="land-report-note">La présente annexe constitue un support de travail. Les limites définitives résultent du levé contradictoire et des titres régulièrement publiés.</p></section>
  </>;
}
