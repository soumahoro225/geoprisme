import type { MapLot, ParcelGeometry } from "./domain";

export type ParcelExportFormat="geojson"|"kml"|"csv"|"shp";

const properties=(lot:MapLot)=>({
  id:lot.id,reference:lot.reference,ilot:lot.ilot,lot:lot.lot,localite:lot.locality,
  surface_m2:lot.area,statut:lot.status,occupation:lot.landUse,operation:lot.operation,
  approuve:lot.approved,expert_geo:lot.expertGeo,
});

const featureCollection=(lots:MapLot[])=>({
  type:"FeatureCollection" as const,
  features:lots.map(lot=>({type:"Feature" as const,id:lot.id,properties:properties(lot),geometry:lot.geometry})),
});

const download=(data:BlobPart,type:string,filename:string)=>{
  const url=URL.createObjectURL(new Blob([data],{type}));
  const anchor=document.createElement("a");anchor.href=url;anchor.download=filename;document.body.appendChild(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
};

const xml=(value:unknown)=>String(value??"").replace(/[<>&"']/g,char=>({"<":"&lt;",">":"&gt;","&":"&amp;",'"':"&quot;","'":"&apos;"})[char] as string);
const kmlRing=(ring:number[][])=>ring.map(([lon,lat])=>`${lon},${lat},0`).join(" ");
const polygonKml=(rings:number[][][])=>`<Polygon><outerBoundaryIs><LinearRing><coordinates>${kmlRing(rings[0])}</coordinates></LinearRing></outerBoundaryIs>${rings.slice(1).map(ring=>`<innerBoundaryIs><LinearRing><coordinates>${kmlRing(ring)}</coordinates></LinearRing></innerBoundaryIs>`).join("")}</Polygon>`;
const geometryKml=(geometry:ParcelGeometry)=>geometry.type==="Polygon"
  ?polygonKml(geometry.coordinates as number[][][])
  :`<MultiGeometry>${(geometry.coordinates as number[][][][]).map(polygonKml).join("")}</MultiGeometry>`;

const csvCell=(value:unknown)=>`"${String(value??"").replaceAll('"','""')}"`;

export async function exportParcels(lots:MapLot[],format:ParcelExportFormat){
  if(!lots.length)throw new Error("Aucun lot ne correspond aux filtres actifs.");
  const stamp=new Date().toISOString().slice(0,10),base=`ogeci-lots-${stamp}`;
  const geojson=featureCollection(lots);
  if(format==="geojson")return download(JSON.stringify(geojson,null,2),"application/geo+json;charset=utf-8",`${base}.geojson`);
  if(format==="csv"){
    const headers=["id","reference","ilot","lot","localite","surface_m2","statut","occupation","operation","approuve","expert_geo","latitude","longitude"];
    const rows=lots.map(lot=>[...Object.values(properties(lot)),lot.centroid[0],lot.centroid[1]].map(csvCell).join(","));
    return download(`\uFEFF${headers.join(",")}\r\n${rows.join("\r\n")}`,"text/csv;charset=utf-8",`${base}.csv`);
  }
  if(format==="kml"){
    const placemarks=lots.map(lot=>`<Placemark><name>${xml(lot.reference||`Lot ${lot.lot}`)}</name><ExtendedData>${Object.entries(properties(lot)).map(([name,value])=>`<Data name="${xml(name)}"><value>${xml(value)}</value></Data>`).join("")}</ExtendedData>${geometryKml(lot.geometry)}</Placemark>`).join("");
    return download(`<?xml version="1.0" encoding="UTF-8"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${base}</name>${placemarks}</Document></kml>`,"application/vnd.google-earth.kml+xml;charset=utf-8",`${base}.kml`);
  }
  const shpwrite=await import("@mapbox/shp-write");
  const zip=await shpwrite.zip(geojson,{folder:"ogeci_lots",filename:base,outputType:"blob",compression:"DEFLATE",types:{polygon:"lots"}});
  download(zip as BlobPart,"application/zip",`${base}.zip`);
}
