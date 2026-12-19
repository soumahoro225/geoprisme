import { clientForRequest, requireSpatialEditor } from "../../../lib/serverAuth";

type ImportRow={id:string;name:string;original_name:string;format:string;target_layer:string;crs:string;import_mode:string;size_bytes:number;feature_count:number|null;status:string;created_at:string};
type ImportDeleteRow={id:string;owner_id:string;object_key:string;name:string};
type RawFeature={type:"Feature";id?:string|number;geometry:{type:string;coordinates:unknown}|null;properties?:Record<string,unknown>|null};
type RawCollection={type:"FeatureCollection";features:RawFeature[];crs?:{properties?:{name?:string}}};
type StandardFeature={type:"Feature";id:string;geometry:{type:string;coordinates:unknown};properties:Record<string,unknown>};

const allowed=new Set(["geojson","json","kml","dxf","shp","zip"]);
const targetLayers=new Set(["lots","ilots","bornes","lotissements","autres"]);
const publicAttributeKeys=new Set(["layer","shape_leng","shape_area","num_lot","num_ilot","superficie","type_dhabi","operation","lotissemen","approuve"]);
const textValue=(value:unknown)=>value===null||value===undefined?"":String(value).trim();
const numberValue=(value:unknown)=>{const parsed=Number(textValue(value).replace(",","."));return Number.isFinite(parsed)&&parsed>=0?parsed:null};
const normalizedKey=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("fr");
const publicAttributes=(properties:Record<string,unknown>)=>Object.fromEntries(Object.entries(properties).filter(([key])=>publicAttributeKeys.has(normalizedKey(key))));

function propertyReader(properties:Record<string,unknown>){
  const entries=new Map(Object.entries(properties).map(([key,value])=>[key.toLocaleLowerCase("fr"),value]));
  return(...keys:string[])=>{for(const key of keys){const value=entries.get(key.toLocaleLowerCase("fr"));if(value!==undefined&&textValue(value)!=="")return value}return undefined};
}

function normalizeFeatures(collection:RawCollection,layerName:string,targetLayer:"lots"|"ilots"){
  const features:StandardFeature[]=[];
  collection.features.forEach((feature,index)=>{
    if(!feature.geometry||!(feature.geometry.type==="Polygon"||feature.geometry.type==="MultiPolygon"))return;
    const source=feature.properties||{},read=propertyReader(source);
    const ilot=textValue(read("ilot","num_ilot","numero_ilot","n_ilot"));
    const lot=textValue(read("lot","num_lot","numero_lot","n_lot"));
    const approved=textValue(read("approuve","approuvé","approved","validation"));
    const lotissement=textValue(read("lotissement","lotissemen"));
    const rawStatus=textValue(read("statut","status")).toLocaleUpperCase("fr");
    const status=rawStatus.includes("BORN")?"BORNEE":rawStatus.includes("VALID")||approved.toLocaleUpperCase("fr")==="OUI"?"VALIDEE":"EN_ETUDE";
    const reference=textValue(read("reference","ref_parcelle","numero","identifiant"))||(targetLayer==="ilots"?`ILOT-${ilot||index+1}`:ilot&&lot?`LOT-I${ilot}-L${lot}`:`${layerName}-${index+1}`);
    features.push({type:"Feature",id:textValue(feature.id)||`${layerName}-${index+1}`,geometry:feature.geometry,properties:{
      reference,ilot,lot,
      locality:textValue(read("localite","localité","commune","village"))||lotissement||"Non renseignée",
      area_m2:numberValue(read("superficie_m2","superficie","superfic_1","shape_area")),
      status,
      land_use:textValue(read("occupation","type_dhabi","land_use","usage"))||"Non renseigné",
      operation:textValue(read("operation","opération"))||"—",
      approved:approved||"—",
      attributes:publicAttributes(source)
    }});
  });
  if(!features.length)throw new Error("Aucun polygone exploitable n’a été trouvé dans le fichier.");
  if(features.length>20000)throw new Error("Cet import dépasse la limite de 20 000 objets par fichier.");
  return{type:"FeatureCollection" as const,features};
}

function selectedSrid(crs:string,collection?:RawCollection){
  const candidate=crs==="Détecter automatiquement"?(collection?.crs?.properties?.name||"EPSG:4326"):crs;
  const srid=Number(candidate.match(/(4326|32629|32630)/)?.[1]||4326);
  if(![4326,32629,32630].includes(srid))throw new Error("Le système de coordonnées n’est pas pris en charge.");
  return srid;
}

async function parseForPostgis(file:File,format:string,crs:string,layerName:string,targetLayer:"lots"|"ilots"){
  if(format==="geojson"){
    const parsed=JSON.parse(await file.text()) as RawCollection|RawFeature;
    const collection:RawCollection=parsed.type==="FeatureCollection"?parsed:{type:"FeatureCollection",features:[parsed]};
    if(!Array.isArray(collection.features))throw new Error("Le GeoJSON ne contient pas de collection d’objets valide.");
    return{collection:normalizeFeatures(collection,layerName,targetLayer),sourceSrid:selectedSrid(crs,collection)};
  }
  if(format==="zip"){
    const {default:parseShapefile}=await import("shpjs");
    const parsed=await parseShapefile(await file.arrayBuffer());
    const collections=(Array.isArray(parsed)?parsed:[parsed]) as RawCollection[];
    const merged:RawCollection={type:"FeatureCollection",features:collections.flatMap(item=>item.features||[])};
    return{collection:normalizeFeatures(merged,layerName,targetLayer),sourceSrid:4326};
  }
  return null;
}

async function inspectFeatures(file:File,format:string){
  try{
    if(format==="geojson"){const data=JSON.parse(await file.text()) as RawCollection|RawFeature;return data.type==="FeatureCollection"&&Array.isArray(data.features)?data.features.length:data.type==="Feature"?1:null}
    if(format==="kml")return((await file.text()).match(/<Placemark\b/gi)||[]).length;
    if(format==="dxf")return((await file.text()).match(/\n(?:POINT|LWPOLYLINE|POLYLINE|LINE|HATCH)\s*\n/gi)||[]).length;
  }catch{return null}
  return null;
}

export async function GET(request:Request){
  if(!await requireSpatialEditor(request))return Response.json({error:"Accès non autorisé."},{status:401});
  const supabase=clientForRequest(request);
  const {data,error}=await supabase.from("spatial_imports").select("id,name,original_name,format,target_layer,crs,import_mode,size_bytes,feature_count,status,created_at").order("created_at",{ascending:false}).limit(30).returns<ImportRow[]>();
  if(error)return Response.json({error:"Impossible de charger l’historique."},{status:500});
  return Response.json({data:data||[]},{headers:{"Cache-Control":"private, no-store"}});
}

export async function DELETE(request:Request){
  const profile=await requireSpatialEditor(request);
  if(!profile)return Response.json({error:"Accès non autorisé."},{status:401});
  const id=new URL(request.url).searchParams.get("id")||"";
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return Response.json({error:"Identifiant d’import invalide."},{status:400});
  const supabase=clientForRequest(request);
  const {data:row,error:readError}=await supabase.from("spatial_imports").select("id,owner_id,object_key,name").eq("id",id).maybeSingle<ImportDeleteRow>();
  if(readError)return Response.json({error:"Impossible de vérifier cet import."},{status:500});
  if(!row)return Response.json({error:"Import introuvable."},{status:404});
  if(profile.role!=="administrateur"&&row.owner_id!==profile.id)return Response.json({error:"Vous ne pouvez supprimer que vos propres imports."},{status:403});
  const {data:removed,error:deleteError}=await supabase.from("spatial_imports").delete().eq("id",id).select("id").maybeSingle();
  if(deleteError||!removed)return Response.json({error:"La suppression des données a été refusée."},{status:500});
  const {error:storageError}=await supabase.storage.from("spatial-imports").remove([row.object_key]);
  return Response.json({data:{id:row.id,name:row.name},warning:storageError?"Les données ont été supprimées, mais le fichier source n’a pas pu être nettoyé.":null});
}

export async function POST(request:Request){
  if(!await requireSpatialEditor(request))return Response.json({error:"Accès non autorisé."},{status:401});
  const supabase=clientForRequest(request),{data:{user}}=await supabase.auth.getUser();
  if(!user)return Response.json({error:"Session invalide."},{status:401});
  const body=await request.formData(),file=body.get("file");
  if(!(file instanceof File))return Response.json({error:"Aucun fichier reçu."},{status:400});
  if(file.size>50*1024*1024)return Response.json({error:"Le fichier dépasse la limite de 50 Mo."},{status:413});
  const rawExt=file.name.split(".").pop()?.toLowerCase()||"",format=rawExt==="json"?"geojson":rawExt;
  if(!allowed.has(rawExt))return Response.json({error:"Format non accepté. Utilisez GeoJSON, SHP/ZIP, KML ou DXF."},{status:415});

  const name=String(body.get("name")||file.name.replace(/\.[^.]+$/,"")),targetLayer=String(body.get("targetLayer")||"lots"),crs=String(body.get("crs")||"EPSG:4326"),importMode=String(body.get("importMode")||"append");
  if(!targetLayers.has(targetLayer))return Response.json({error:"Couche cible non prise en charge."},{status:400});
  let parsed:null|Awaited<ReturnType<typeof parseForPostgis>>=null;
  try{if(targetLayer==="lots"||targetLayer==="ilots")parsed=await parseForPostgis(file,format,crs,name,targetLayer)}catch(error){return Response.json({error:error instanceof Error?error.message:"Le fichier spatial est invalide."},{status:422})}

  const id=crypto.randomUUID(),createdAt=new Date().toISOString(),objectKey=`imports/${createdAt.slice(0,10)}/${id}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
  const initialCount=parsed?.collection.features.length??await inspectFeatures(file,format);
  const initialStatus=parsed?"En traitement":"Stocké – conversion requise";
  const {error:uploadError}=await supabase.storage.from("spatial-imports").upload(objectKey,file,{contentType:file.type||"application/octet-stream",upsert:false});
  if(uploadError)return Response.json({error:"Le fichier n’a pas pu être stocké."},{status:500});
  const {error:insertError}=await supabase.from("spatial_imports").insert({id,owner_id:user.id,name,original_name:file.name,format,target_layer:targetLayer,crs,import_mode:importMode,object_key:objectKey,size_bytes:file.size,feature_count:initialCount,status:initialStatus,created_at:createdAt});
  if(insertError){await supabase.storage.from("spatial-imports").remove([objectKey]);return Response.json({error:"L’import n’a pas pu être enregistré."},{status:500})}

  let integratedCount=0,status=initialStatus;
  if(parsed){
    try{
      for(let offset=0;offset<parsed.collection.features.length;offset+=250){
        const batch={type:"FeatureCollection",features:parsed.collection.features.slice(offset,offset+250)};
        const rpcName=targetLayer==="ilots"?"import_ilots_geojson":"import_parcelles_geojson";
        const {data,error}=await supabase.rpc(rpcName,{p_import_id:id,p_feature_collection:batch,p_source_srid:parsed.sourceSrid,p_import_mode:offset===0?importMode:"append"});
        if(error)throw new Error(error.message);
        integratedCount+=Number(data||0);
      }
      status="Intégré dans PostGIS";
      await supabase.from("spatial_imports").update({feature_count:integratedCount,status}).eq("id",id);
    }catch{
      await supabase.from(targetLayer==="ilots"?"ilots":"parcelles").delete().eq("import_id",id);
      status="Échec de l’intégration";
      await supabase.from("spatial_imports").update({status}).eq("id",id);
      return Response.json({error:"Le fichier est stocké, mais son intégration PostGIS a échoué."},{status:500});
    }
  }

  return Response.json({data:{id,name,original_name:file.name,format,target_layer:targetLayer,crs,import_mode:importMode,size_bytes:file.size,feature_count:parsed?integratedCount:initialCount,status,created_at:createdAt,integrated:Boolean(parsed)}},{status:201});
}
