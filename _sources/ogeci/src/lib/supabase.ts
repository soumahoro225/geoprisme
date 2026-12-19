import { createClient } from "@supabase/supabase-js";

const url=undefined||"https://etgpfrleojjfswdyhuaz.supabase.co";
const key=undefined||"sb_publishable_SSmBo5rdDeRWYyRVYb0L2Q_En1biEZ4";

export const supabase=createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});

export type OgeciRole="administrateur"|"geometre"|"technicien"|"consultant"|"lecteur";
export type OgeciProfile={id:string;email:string;full_name:string;role:OgeciRole;active:boolean;created_at:string};
