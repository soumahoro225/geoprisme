// Les anciennes routes serveur (/api/...) sont exécutées directement dans le navigateur :
// elles n'utilisent que Supabase avec le jeton de l'utilisateur (droits appliqués par RLS).
import * as parcelles from "./app/api/parcelles/route";
import * as imports from "./app/api/imports/route";
type Handler=(request:Request)=>Promise<Response>;
const routes:Record<string,Record<string,Handler>>={"/api/parcelles":parcelles as never,"/api/imports":imports as never,"/api/health":{GET:async()=>Response.json({status:"ok",runtime:"navigateur"})}};
const nativeFetch=window.fetch.bind(window);
window.fetch=async(input:RequestInfo|URL,init?:RequestInit)=>{
  const raw=typeof input==="string"?input:input instanceof URL?input.href:input.url;
  if(raw.startsWith("/api/")){
    const url=new URL(raw,"https://geoprisme.com");
    const route=routes[url.pathname],method=(init?.method||(input instanceof Request?input.method:"GET")).toUpperCase();
    const handler=route?.[method];
    if(!handler)return Response.json({error:"Route inconnue."},{status:404});
    const request=new Request(url.href,{...init,method});
    try{return await handler(request)}catch(error){return Response.json({error:error instanceof Error?error.message:"Erreur inattendue."},{status:500})}
  }
  return nativeFetch(input as RequestInfo,init);
};
