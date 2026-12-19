import { clientForRequest, requireOgeciUser } from "../../../lib/serverAuth";

type SearchRow={id:string;reference:string;locality:string;area_m2:number;status:string;updated_at:string;centroid_lat:number;centroid_lon:number};
const statusLabel=(value:string)=>value==="BORNEE"?"Bornée":value==="VALIDEE"?"Validée":"En étude";

export async function GET(request:Request){
  if(!await requireOgeciUser(request))return Response.json({error:"Accès non autorisé."},{status:401});
  const supabase=clientForRequest(request),params=new URL(request.url).searchParams;

  if(params.get("view")==="map"){
    const limit=Math.min(10000,Math.max(1,Number(params.get("limit"))||10000));
    const {data,error}=await supabase.rpc("parcelles_geojson",{p_limit:limit});
    if(error)return Response.json({error:"Impossible de charger la carte PostGIS.",detail:error.message},{status:500});
    return Response.json({data},{headers:{"Cache-Control":"private, no-store"}});
  }

  const q=params.get("q")?.trim()||"";
  const {data,error}=await supabase.rpc("search_parcelles",{p_q:q,p_limit:25});
  if(error)return Response.json({error:"Impossible d’interroger les parcelles.",detail:error.message},{status:500});
  const rows=((data||[]) as SearchRow[]).map(row=>({id:row.id,reference:row.reference,locality:row.locality,areaM2:Number(row.area_m2),status:statusLabel(row.status),updatedAt:row.updated_at,centroid:{latitude:Number(row.centroid_lat),longitude:Number(row.centroid_lon)}}));
  return Response.json({data:rows,meta:{source:"postgis",count:rows.length}},{headers:{"Cache-Control":"private, no-store"}});
}
