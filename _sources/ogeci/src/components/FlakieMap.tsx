"use client";

import { useEffect, useRef, useState } from "react";
import type { FeatureGroup, Map as LeafletMap, Path, TileLayer } from "leaflet";
import { supabase } from "../lib/supabase";
import type { MapData, MapLot, ParcelFeature, ParcelFeatureCollection, ParcelFilterOptions } from "../lib/domain";

function toLot(feature:ParcelFeature):MapLot{
  const coordinates=feature.geometry.type==="Polygon"?feature.geometry.coordinates[0]:(feature.geometry.coordinates[0] as number[][][])[0];
  return{id:feature.id,reference:feature.properties.reference,ilot:feature.properties.ilot||"—",lot:feature.properties.lot||"—",area:Number(feature.properties.areaM2)||0,landUse:feature.properties.landUse||"Non renseigné",operation:feature.properties.operation||"—",approved:feature.properties.approved||"—",expertGeo:feature.properties.expertGeo||"—",status:feature.properties.status,locality:feature.properties.locality||"Non renseignée",centroid:[feature.properties.centroid[1],feature.properties.centroid[0]],latLngs:(coordinates as number[][]).map(([lon,lat])=>[lat,lon]),geometry:feature.geometry};
}

type FlakieMapProps={
  onSelect:(lot:MapLot)=>void;
  onDataChange?:(data:MapData)=>void;
  onViewportChange?:(lotIds:string[])=>void;
  onFilterOptionsChange?:(options:ParcelFilterOptions)=>void;
  accessToken:string;
  refreshKey?:number;
  showLots?:boolean;
  showIlots?:boolean;
  baseMode?:"plan"|"satellite";
  filterQuery?:string;
  expertFilter?:string;
  approvedFilter?:string;
  operationFilter?:string;
};

const uniqueValues=(values:(string|null|undefined)[])=>Array.from(new Set(values.map(value=>value?.trim()).filter((value):value is string=>Boolean(value)&&value!=="—"))).sort((a,b)=>a.localeCompare(b,"fr"));

export default function FlakieMap({onSelect,onDataChange,onViewportChange,onFilterOptionsChange,accessToken,refreshKey=0,showLots=true,showIlots=true,baseMode="plan",filterQuery="",expertFilter="",approvedFilter="",operationFilter=""}:FlakieMapProps){
  const container=useRef<HTMLDivElement>(null),map=useRef<LeafletMap|null>(null),lotLayer=useRef<FeatureGroup|null>(null),ilotLayer=useRef<FeatureGroup|null>(null),expertLayer=useRef<FeatureGroup|null>(null),selected=useRef<Path|null>(null),baseLayer=useRef<TileLayer|null>(null),hasFittedData=useRef(false);
  const lastFittedQuery=useRef("");
  const onSelectRef=useRef(onSelect),onDataChangeRef=useRef(onDataChange),onViewportChangeRef=useRef(onViewportChange),onFilterOptionsChangeRef=useRef(onFilterOptionsChange),dataRef=useRef<MapData|null>(null),syncViewportRef=useRef<()=>void>(()=>{}),syncExpertLayerRef=useRef<()=>void>(()=>{});
  const [collection,setCollection]=useState<ParcelFeatureCollection|null>(null),[ready,setReady]=useState(false),[error,setError]=useState(""),[displayedCount,setDisplayedCount]=useState<number|null>(null);
  useEffect(()=>{onSelectRef.current=onSelect;onDataChangeRef.current=onDataChange;onViewportChangeRef.current=onViewportChange;onFilterOptionsChangeRef.current=onFilterOptionsChange},[onSelect,onDataChange,onViewportChange,onFilterOptionsChange]);

  useEffect(()=>{
    let active=true;
    Promise.resolve().then(async()=>{
      if(active)setError("");
      const request=(token:string)=>fetch("/api/parcelles?view=map&limit=10000",{headers:{Authorization:`Bearer ${token}`},cache:"no-store"});
      let response=await request(accessToken);
      if(response.status===401){const {data}=await supabase.auth.refreshSession();if(!data.session)throw new Error("Session expirée");response=await request(data.session.access_token)}
      const payload=await response.json();if(!response.ok)throw new Error(payload.error||"Chargement impossible");
      if(active){
        const nextCollection=payload.data as ParcelFeatureCollection;
        hasFittedData.current=false;
        setCollection(nextCollection);
        (window as unknown as {__ogeciIlots?:unknown;__ogeciLots?:unknown}).__ogeciIlots=nextCollection.ilots||[];(window as unknown as {__ogeciLots?:unknown}).__ogeciLots=nextCollection.features||[];
        onFilterOptionsChangeRef.current?.({
          experts:uniqueValues(nextCollection.features.map(feature=>feature.properties.expertGeo)),
          approvals:uniqueValues(nextCollection.features.map(feature=>feature.properties.approved)),
          operations:uniqueValues(nextCollection.features.map(feature=>feature.properties.operation)),
        });
      }
    }).catch(()=>{if(active)setError("La couche PostGIS n’est pas disponible.")});
    return()=>{active=false};
  },[accessToken,refreshKey]);

  useEffect(()=>{
    if(!container.current||map.current)return;
    let cancelled=false;
    import("leaflet").then(L=>{
      if(cancelled||!container.current)return;
      const leafletMap=L.map(container.current,{preferCanvas:true,zoomControl:false,minZoom:5,maxZoom:21});map.current=leafletMap;(window as unknown as {__ogeciMap?:unknown}).__ogeciMap=leafletMap;window.dispatchEvent(new Event("ogeci-carte-prete"));
      baseLayer.current=L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(leafletMap);
      L.control.zoom({position:"topright"}).addTo(leafletMap);L.control.scale({imperial:false,position:"bottomright"}).addTo(leafletMap);
      leafletMap.fitBounds([[4.35,-8.60],[10.74,-2.49]],{padding:[18,18]});
      syncViewportRef.current=()=>{const current=dataRef.current;if(!current||!map.current)return;const bounds=map.current.getBounds();onViewportChangeRef.current?.(current.lots.filter(feature=>bounds.contains(feature.centroid)).map(feature=>feature.id))};
      leafletMap.on("moveend",()=>syncViewportRef.current());leafletMap.on("zoomend",()=>{syncViewportRef.current();syncExpertLayerRef.current()});setReady(true);window.setTimeout(()=>leafletMap.invalidateSize(),80);
    });
    return()=>{cancelled=true;map.current?.remove();map.current=null;setReady(false)};
  },[]);

  useEffect(()=>{
    if(!ready||!map.current||!collection)return;
    let cancelled=false;
    import("leaflet").then(L=>{
      if(cancelled||!map.current)return;
      lotLayer.current?.removeFrom(map.current);ilotLayer.current?.removeFrom(map.current);expertLayer.current?.removeFrom(map.current);selected.current=null;
      const needle=filterQuery.trim().toLocaleLowerCase("fr");
      const features=collection.features.filter(feature=>{
        const properties=feature.properties;
        const matchesQuery=!needle||[properties.reference,properties.ilot,properties.lot,properties.locality,properties.operation,properties.approved,properties.expertGeo].some(value=>value?.toLocaleLowerCase("fr").includes(needle));
        return matchesQuery
          &&(!expertFilter||properties.expertGeo?.trim()===expertFilter)
          &&(!approvedFilter||properties.approved?.trim()===approvedFilter)
          &&(!operationFilter||properties.operation?.trim()===operationFilter);
      });
      const renderer=L.canvas({padding:.35}),lots=features.map(toLot),nextData:MapData={meta:{lotCount:features.length,ilotCount:collection.meta.ilotCount,crs:collection.meta.crs},lots};
      setDisplayedCount(features.length);
      dataRef.current=nextData;onDataChangeRef.current?.(nextData);
      ilotLayer.current=L.geoJSON(collection.ilots as never,{style:{renderer,color:"#246c59",weight:1.9,fillColor:"#d9eee7",fillOpacity:.08,interactive:false}});
      const expertIcon=L.divIcon({className:"expert-geo-marker",html:"",iconSize:[28,28],iconAnchor:[14,14]});
      expertLayer.current=L.featureGroup(features.filter(feature=>Boolean(feature.properties.expertGeo?.trim())).map(feature=>L.marker([feature.properties.centroid[1],feature.properties.centroid[0]],{icon:expertIcon,interactive:false,keyboard:false})));
      syncExpertLayerRef.current=()=>{
        const currentMap=map.current,currentLayer=expertLayer.current;
        if(!currentMap||!currentLayer)return;
        if(showLots&&currentMap.getZoom()>=17)currentLayer.addTo(currentMap);else currentLayer.removeFrom(currentMap);
      };
      lotLayer.current=L.geoJSON(features as never,{style:{renderer,color:"#c88200",weight:.8,fillColor:"#f7d98a",fillOpacity:.42},onEachFeature:(raw,layer)=>{
        const lot=toLot(raw as unknown as ParcelFeature),path=layer as Path;
        if(lot.lot!=="—")layer.bindTooltip(`Lot ${lot.lot}`,{permanent:false,sticky:true,direction:"top",className:"lot-number-label",interactive:false,opacity:1});
        layer.on("mouseover",()=>path.setStyle({weight:1.8,fillOpacity:.62}));
        layer.on("mouseout",()=>{if(selected.current!==path)path.setStyle({color:"#c88200",weight:.8,fillColor:"#f7d98a",fillOpacity:.42})});
        layer.on("click",()=>{selected.current?.setStyle({color:"#c88200",weight:.8,fillColor:"#f7d98a",fillOpacity:.42});selected.current=path;path.setStyle({color:"#075f4b",weight:2.4,fillColor:"#f2a51a",fillOpacity:.78});onSelectRef.current(lot)});
      }});
      if(showIlots)ilotLayer.current.addTo(map.current);if(showLots)lotLayer.current.addTo(map.current);syncExpertLayerRef.current();syncViewportRef.current();
      if(!hasFittedData.current){const lotBounds=lotLayer.current.getBounds(),bounds=lotBounds.isValid()?lotBounds:ilotLayer.current.getBounds();if(bounds.isValid()){map.current.fitBounds(bounds,{padding:[22,22],maxZoom:18});hasFittedData.current=true}}
      else if(needle.length>=2&&needle!==lastFittedQuery.current&&features.length>0&&features.length<=25){const bounds=lotLayer.current.getBounds();if(bounds.isValid())map.current.fitBounds(bounds,{padding:[34,34],maxZoom:18})}
      lastFittedQuery.current=needle;
    });
    return()=>{cancelled=true};
  },[approvedFilter,collection,expertFilter,filterQuery,operationFilter,ready,showIlots,showLots]);

  useEffect(()=>{if(!map.current||!lotLayer.current)return;if(showLots)lotLayer.current.addTo(map.current);else lotLayer.current.removeFrom(map.current);syncExpertLayerRef.current()},[showLots]);
  useEffect(()=>{if(!map.current||!ilotLayer.current)return;if(showIlots)ilotLayer.current.addTo(map.current);else ilotLayer.current.removeFrom(map.current)},[showIlots]);
  useEffect(()=>{if(!map.current)return;import("leaflet").then(L=>{if(!map.current)return;baseLayer.current?.removeFrom(map.current);baseLayer.current=(baseMode==="satellite"?L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",{maxZoom:19,attribution:"Esri, Maxar, Earthstar Geographics"}):L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})).addTo(map.current);baseLayer.current.bringToBack()})},[baseMode,ready]);

  return <><div ref={container} className="leaflet-map" aria-label="Carte Leaflet des lots PostGIS"/>{error?<div className="real-map-badge error">{error}</div>:<div className="real-map-badge"><strong>{displayedCount?.toLocaleString("fr-FR")??"…"}</strong> lots affichés · <strong>{collection?.meta.ilotCount??"…"}</strong> îlots <span>PostgreSQL/PostGIS · {baseMode==="plan"?"OSM":"Satellite"}</span></div>}</>;
}
