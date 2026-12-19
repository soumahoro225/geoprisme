"use client";

import { useEffect, useState } from "react";
import { supabase, type OgeciProfile, type OgeciRole } from "../lib/supabase";
const labels:Record<OgeciRole,string>={administrateur:"Administrateur",geometre:"Géomètre-expert",technicien:"Technicien",consultant:"Consultant",lecteur:"Lecteur"};

export default function UserManagement({onClose}:{onClose:()=>void}){
  const [users,setUsers]=useState<OgeciProfile[]>([]),[message,setMessage]=useState("");
  const load=()=>supabase.from("profiles").select("id,email,full_name,role,active,created_at").order("created_at").then(({data})=>setUsers((data||[]) as OgeciProfile[]));
  useEffect(()=>{load()},[]);
  const update=async(id:string,values:Partial<Pick<OgeciProfile,"role"|"active">>)=>{const {error}=await supabase.from("profiles").update(values).eq("id",id);setMessage(error?"Modification refusée.":"Compte mis à jour.");if(!error)load();window.setTimeout(()=>setMessage(""),1800)};
  return <div className="users-overlay" role="dialog" aria-modal="true" aria-label="Gestion des utilisateurs"><header><div><span>Administration</span><h2>Utilisateurs et droits d’accès</h2></div><button onClick={onClose}>×</button></header><div className="users-body"><section className="users-summary"><article><strong>{users.length}</strong><span>Comptes</span></article><article><strong>{users.filter(u=>u.active).length}</strong><span>Actifs</span></article><article><strong>{users.filter(u=>u.role==="administrateur").length}</strong><span>Administrateurs</span></article></section><div className="users-note"><b>Création des comptes</b><p>Chaque collaborateur crée son compte depuis l’écran de connexion. Un administrateur lui attribue ensuite le rôle adapté.</p></div>{message&&<p className="users-message">{message}</p>}<section className="users-table"><table><thead><tr><th>Utilisateur</th><th>Adresse e-mail</th><th>Rôle</th><th>État</th></tr></thead><tbody>{users.map(user=><tr key={user.id}><td><strong>{user.full_name||"Sans nom"}</strong><span>Inscrit le {new Date(user.created_at).toLocaleDateString("fr-FR")}</span></td><td>{user.email}</td><td><select value={user.role} onChange={e=>update(user.id,{role:e.target.value as OgeciRole})}>{Object.entries(labels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></td><td><button className={user.active?"active":"inactive"} onClick={()=>update(user.id,{active:!user.active})}>{user.active?"● Actif":"○ Désactivé"}</button></td></tr>)}</tbody></table></section></div></div>;
}
