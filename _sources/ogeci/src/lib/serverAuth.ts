import { createClient } from "@supabase/supabase-js";

const url=undefined||"https://etgpfrleojjfswdyhuaz.supabase.co";
const key=undefined||"sb_publishable_SSmBo5rdDeRWYyRVYb0L2Q_En1biEZ4";

export const clientForRequest=(request:Request)=>createClient(url,key,{global:{headers:{Authorization:request.headers.get("authorization")||""}},auth:{persistSession:false,autoRefreshToken:false}});

export async function requireOgeciUser(request:Request){
  const authorization=request.headers.get("authorization")||"";
  if(!authorization.startsWith("Bearer "))return null;
  const headers={apikey:key,Authorization:authorization};
  const userResponse=await fetch(`${url}/auth/v1/user`,{headers});
  if(!userResponse.ok)return null;
  const user=await userResponse.json() as {id:string};
  const profileResponse=await fetch(`${url}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,role,active`,{headers});
  if(!profileResponse.ok)return null;
  const profiles=await profileResponse.json() as {id:string;role:string;active:boolean}[];
  const profile=profiles[0];
  return profile?.active?profile:null;
}

export async function requireSpatialEditor(request:Request){
  const profile=await requireOgeciUser(request);
  return profile&&(profile.role==="administrateur"||profile.role==="geometre")?profile:null;
}
