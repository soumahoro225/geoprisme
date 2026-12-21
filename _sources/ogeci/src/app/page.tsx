"use client";

import { useDeferredValue, useMemo, useState } from "react";
import Image from "next/image";
import dynamic from "next/dynamic";
import FlakieMap from "../components/FlakieMap";
import type { MapData, MapLot, ParcelFilterOptions } from "../lib/domain";
import TechnicalDossier from "../components/TechnicalDossier";
import CabinetModule from "../components/CabinetModule";
import DataImport from "../components/DataImport";
import AuthGate, { useAuth } from "../components/AuthGate";
import UserManagement from "../components/UserManagement";
import Tracabilite from "../components/Tracabilite";
import CouchesDWG from "../components/CouchesDWG";
import { envoyerVersFoncier } from "../lib/versFoncier";
import { exportParcels, type ParcelExportFormat } from "../lib/parcelExports";

const fmt=(n:number,d=0)=>new Intl.NumberFormat("fr-FR",{maximumFractionDigits:d}).format(n);
const LandReport=dynamic(()=>import("../components/LandReport"));

export default function Home(){return <AuthGate><Dashboard/></AuthGate>}

function Dashboard(){
  const {session,profile,signOut}=useAuth();
  const [mapData,setMapData]=useState<MapData|null>(null);
  const [query,setQuery]=useState("");
  const [expertFilter,setExpertFilter]=useState("");
  const [approvedFilter,setApprovedFilter]=useState("");
  const [operationFilter,setOperationFilter]=useState("");
  const [filterOptions,setFilterOptions]=useState<ParcelFilterOptions>({experts:[],approvals:[],operations:[]});
  const [selected,setSelected]=useState<MapLot|null>(null);
  const [drawer,setDrawer]=useState(false);
  const [showLots,setShowLots]=useState(true);
  const [showIlots,setShowIlots]=useState(true);
  const [baseMode,setBaseMode]=useState<"plan"|"satellite">("plan");
  const [toast,setToast]=useState("");
  const [dossierOpen,setDossierOpen]=useState(false);
  const [reportOpen,setReportOpen]=useState<"certificate"|"expertise"|null>(null);
  const [cabinetOpen,setCabinetOpen]=useState(false);
  const [importOpen,setImportOpen]=useState(false);
  const [visibleLotIds,setVisibleLotIds]=useState<string[]|null>(null);
  const [usersOpen,setUsersOpen]=useState(false);
  const [traceOpen,setTraceOpen]=useState(false);
  const [refreshKey,setRefreshKey]=useState(0);
  const deferredQuery=useDeferredValue(query);

  const notify=(message:string)=>{setToast(message);window.setTimeout(()=>setToast(""),2400)};
  const runExport=async(format:ParcelExportFormat)=>{
    try{await exportParcels(mapData?.lots??[],format);notify(`Export ${format==="shp"?"Shapefile":format.toUpperCase()} téléchargé.`)}
    catch(error){notify(error instanceof Error?error.message:"Export impossible.")}
  };

  const stats=useMemo(()=>{
    const allLots=mapData?.lots??[];const visibleSet=visibleLotIds?new Set(visibleLotIds):null;const lots=visibleSet?allLots.filter(l=>visibleSet.has(l.id)):allLots;const area=lots.reduce((s,l)=>s+l.area,0);const approved=lots.filter(l=>l.approved.toUpperCase()==="OUI").length;
    return{lotCount:lots.length,ilotCount:new Set(lots.map(l=>l.ilot)).size,area,approved};
  },[mapData,visibleLotIds]);
  const reset=()=>{setQuery("");setExpertFilter("");setApprovedFilter("");setOperationFilter("");setShowLots(true);setShowIlots(true);setBaseMode("plan");setSelected(null)};

  if(cabinetOpen)return <CabinetModule onClose={()=>setCabinetOpen(false)}/>;

  return <main className="dashboard-shell">
    <header className="dashboard-header">
      <div className="header-main">
        <div className="brand-mark official-logo"><Image src="/ogeci/logo-ogeci.png" width={42} height={42} alt="Logo de l’Ordre des Géomètres-Experts de Côte d’Ivoire"/></div>
        <div><h1>OGECI Foncier</h1><p>Plateforme nationale des géomètres-experts · <span className="mono">{fmt(mapData?.meta.lotCount??0)} lots</span></p></div>
        <div className="header-spacer"/>
        <span className="user-role">{profile.full_name||profile.email}<b>{profile.role}</b></span>
        <button className="btn ghost" onClick={()=>setImportOpen(true)}>Importer des données</button>
        <a className="btn" href="/ogeci-dt/" style={{textDecoration:"none"}}>Dossiers techniques</a>
        <button className="btn trace-btn" onClick={()=>setTraceOpen(true)}>Traçabilité des dossiers</button>
        <a className="btn module-btn" href="/controle/#dossiers" target="_top" style={{textDecoration:"none"}}>Gestion de cabinet</a>
        <select className="select" aria-label="Lotissement"><option>Aucune couche publiée</option></select>
        <button className="btn" onClick={()=>setDrawer(true)}>Filtres &amp; exports</button>
        <button className="logout-btn" onClick={signOut} aria-label="Se déconnecter">↪</button>
      </div>
      <section className="kpi-grid" aria-label="Indicateurs fonciers">
        <article className="kpi"><strong>{fmt(stats.lotCount)}</strong><span>Lots visibles sur la carte</span></article>
        <article className="kpi copper"><strong>{fmt(stats.ilotCount)}</strong><span>Îlots visibles</span></article>
        <article className="kpi"><strong>{stats.area?fmt(stats.area/10000,1):"…"} <small>ha</small></strong><span>Surface totale</span></article>
        <article className="kpi copper"><strong>{fmt(stats.approved)}</strong><span>Lots approuvés</span></article>
        <article className="kpi"><strong>EPSG:32630</strong><span>Système de référence</span></article>
      </section>
    </header>

    <div className="dashboard-body">
      <section className="map-column card">
        <div className="card-title"><div><span>Exploration spatiale</span><h2>Carte foncière</h2></div><div className="map-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Rechercher un lot ou un îlot…" aria-label="Rechercher un lot ou un îlot"/></div></div>
        <div className="map-shell"><FlakieMap onSelect={setSelected} onDataChange={data=>{setMapData(data);setVisibleLotIds(null);setSelected(current=>current&&data.lots.some(lot=>lot.id===current.id)?current:null)}} onViewportChange={setVisibleLotIds} onFilterOptionsChange={setFilterOptions} accessToken={session.access_token} refreshKey={refreshKey} showLots={showLots} showIlots={showIlots} baseMode={baseMode} filterQuery={deferredQuery} expertFilter={expertFilter} approvedFilter={approvedFilter} operationFilter={operationFilter}/><div className="map-logo" title="OGECI"><Image src="/ogeci/logo-ogeci.png" width={52} height={52} alt="Logo OGECI sur la carte"/></div><div className="base-switch"><button className={baseMode==="plan"?"active":""} onClick={()=>setBaseMode("plan")}>Plan</button><button className={baseMode==="satellite"?"active":""} onClick={()=>setBaseMode("satellite")}>Satellite</button></div></div>
        <div className="map-footer"><span><i className="legend-swatch lot"/> Lots ({fmt(mapData?.meta.lotCount??0)})</span><span><i className="legend-line"/> Îlots ({fmt(mapData?.meta.ilotCount??0)})</span><b>Données sécurisées · PostgreSQL/PostGIS</b></div>
      </section>

      <aside className="analytics-panel">
        <section className="card detail-card"><h2>Fiche d’information du lot</h2>{selected?<div className="detail-content"><div className="selection-summary"><div><b className="mono">{selected.lot}</b><span>Lot</span></div><div><b className="mono">{selected.ilot}</b><span>Îlot</span></div><div><b>{fmt(selected.area,2)}</b><span>m²</span></div></div><dl><dt>Référence</dt><dd className="mono">{selected.reference}</dd><dt>Localité</dt><dd>{selected.locality}</dd><dt>Expert-GEO</dt><dd>{selected.expertGeo}</dd><dt>Occupation</dt><dd>{selected.landUse}</dd><dt>Opération</dt><dd>{selected.operation}</dd><dt>Statut</dt><dd><span className="badge">{selected.status}</span></dd><dt>Approbation</dt><dd><span className="badge">● {selected.approved}</span></dd><dt>Coordonnées</dt><dd className="mono">{selected.centroid[0].toFixed(5)}, {selected.centroid[1].toFixed(5)}</dd></dl><div className="lot-actions"><button className="btn ghost" onClick={()=>envoyerVersFoncier("dt",selected,mapData?.lots??[])}>Dossier technique</button><button className="btn ghost" onClick={()=>envoyerVersFoncier("cl",selected,mapData?.lots??[])}>Certificat de localisation</button><button className="btn ghost" onClick={()=>setReportOpen("expertise")}>Expertise foncière</button></div></div>:<p className="empty-state">Sélectionnez un lot directement sur la carte.</p>}</section>
        <section className="card layer-card"><h2>Couches de la carte</h2><div className="layer-list"><label><span><i className="legend-swatch lot"/><b>Lots cadastraux</b></span><input type="checkbox" checked={showLots} onChange={e=>setShowLots(e.target.checked)}/></label><label><span><i className="legend-line"/><b>Îlots</b></span><input type="checkbox" checked={showIlots} onChange={e=>setShowIlots(e.target.checked)}/></label><div className="layer-basemap"><span>Fond cartographique</span><div><button className={baseMode==="plan"?"active":""} onClick={()=>setBaseMode("plan")}>Plan</button><button className={baseMode==="satellite"?"active":""} onClick={()=>setBaseMode("satellite")}>Satellite</button></div></div></div></section>
        <CouchesDWG/>
      </aside>
    </div>

    <footer>OGECI FONCIER · {fmt(mapData?.meta.lotCount??0)} lots en base · PostgreSQL/PostGIS sécurisé</footer>
    {drawer&&<><button className="drawer-backdrop" aria-label="Fermer" onClick={()=>setDrawer(false)}/><aside className="drawer" role="dialog" aria-label="Filtres et exports"><div className="drawer-head"><div><span>Paramètres</span><h2>Filtres &amp; exports</h2></div><button onClick={()=>setDrawer(false)} aria-label="Fermer">×</button></div><div className="drawer-body"><label>Recherche<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Numéro de lot ou d’îlot"/></label><div className="drawer-section filter-fields"><h3>Attributs fonciers</h3><label>Expert-GEO<select value={expertFilter} onChange={e=>setExpertFilter(e.target.value)}><option value="">Tous les experts</option>{filterOptions.experts.map(value=><option key={value} value={value}>{value}</option>)}</select></label><label>Approuvé<select value={approvedFilter} onChange={e=>setApprovedFilter(e.target.value)}><option value="">Tous les états</option>{filterOptions.approvals.map(value=><option key={value} value={value}>{value}</option>)}</select></label><label>OPERATION<select value={operationFilter} onChange={e=>setOperationFilter(e.target.value)}><option value="">Toutes les opérations</option>{filterOptions.operations.map(value=><option key={value} value={value}>{value}</option>)}</select></label></div><div className="drawer-section"><h3>Couches cartographiques</h3><label className="check"><input type="checkbox" checked={showLots} onChange={e=>setShowLots(e.target.checked)}/><i className="legend-swatch lot"/> Lots</label><label className="check"><input type="checkbox" checked={showIlots} onChange={e=>setShowIlots(e.target.checked)}/><i className="legend-line"/> Îlots</label></div><div className="drawer-section"><h3>Fond cartographique</h3><select value={baseMode} onChange={e=>setBaseMode(e.target.value as "plan"|"satellite")}><option value="plan">OpenStreetMap</option><option value="satellite">Imagerie satellite</option></select></div><div className="drawer-section"><h3>Actions</h3><button className="btn ghost full" onClick={reset}>Réinitialiser les filtres</button><div className="export-grid"><button onClick={()=>runExport("geojson")}>GeoJSON</button><button onClick={()=>runExport("kml")}>KML</button><button onClick={()=>runExport("csv")}>CSV</button><button onClick={()=>runExport("shp")}>Shapefile</button></div></div></div></aside></>}
    {toast&&<div className="toast" role="status">{toast}</div>}
    {dossierOpen&&selected&&<TechnicalDossier lot={selected} onClose={()=>setDossierOpen(false)}/>} 
    {reportOpen&&selected&&<LandReport kind={reportOpen} lot={selected} onClose={()=>setReportOpen(null)}/>} 
    {importOpen&&<DataImport onClose={()=>setImportOpen(false)} onImported={()=>{setRefreshKey(value=>value+1);notify("La carte PostGIS a été actualisée.")}}/>} 
    {traceOpen&&<Tracabilite lots={mapData?.lots||[]} selected={selected} profile={profile} onClose={()=>setTraceOpen(false)}/>}
    {usersOpen&&<UserManagement onClose={()=>setUsersOpen(false)}/>}
  </main>;
}
