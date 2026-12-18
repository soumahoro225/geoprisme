/* GéoPrisme · outils communs au comptoir (location, impressions) */
export const $ = id => document.getElementById(id);
export const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const dfr = d => { if (!d) return '—'; const p = String(d).slice(0, 10).split('-'); return p[2] + '/' + p[1] + '/' + p[0]; };
export const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
// Logo intégré aux documents imprimés (chargé une fois, inclus dans la page pour être sûr qu'il s'imprime)
let logoData = new URL('/images/logo-doc.png', location.origin).href;
fetch(logoData).then(r => r.ok ? r.blob() : null).then(b => { if (!b) return; const f = new FileReader(); f.onload = () => { logoData = f.result; }; f.readAsDataURL(b); }).catch(() => {});
export const logo = () => logoData;
export const today = () => iso(new Date());
export const fcfa = n => Math.round(+n || 0).toLocaleString('fr-FR') + ' FCFA';
export const jours = (a, b) => Math.round((new Date(b + 'T12:00') - new Date(a + 'T12:00')) / 864e5);
export const MODES = { '': '—', especes: 'Espèces', orange_money: 'Orange Money', wave: 'Wave', mtn_momo: 'MTN MoMo', moov_money: 'Moov Money', virement: 'Virement', cheque: 'Chèque', autre: 'Autre' };
export const opts = (o, sel) => Object.keys(o).map(k => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(Array.isArray(o[k]) ? o[k][0] : o[k]) + '</option>').join('');

// Champ client : liste des clients existants, ou saisie d'un nouveau
export function champClient(prefix, c) {
  const G = window.gpG;
  return '<div><label class="lbl" for="' + prefix + 'Cli">Client (choisir ou saisir un nouveau)</label><input type="text" id="' + prefix + 'Cli" list="' + prefix + 'CliDL" autocomplete="off" value="' + esc(c ? c.nom + ' (' + c.numero + ')' : '') + '"><datalist id="' + prefix + 'CliDL">' + G.clients.map(x => '<option value="' + esc(x.nom + ' (' + x.numero + ')') + '">').join('') + '</datalist><span class="muted" id="' + prefix + 'CliInfo" style="font-size:13px"></span></div>'
    + '<div><label class="lbl" for="' + prefix + 'Tel">Téléphone</label><input type="text" id="' + prefix + 'Tel" inputmode="tel" value="' + esc(c ? c.telephone : '') + '"></div>';
}
export function trouverClient(prefix) {
  const G = window.gpG, t = $(prefix + 'Cli').value.trim(), m = t.match(/\((CL-\d+)\)$/);
  let c = m ? G.clients.find(x => x.numero === m[1]) : null;
  if (!c && t) { const s = G.clients.filter(x => x.nom.toLowerCase() === t.toLowerCase()); if (s.length === 1) c = s[0]; }
  return c || null;
}
export function brancherClient(prefix) {
  const maj = () => { const c = trouverClient(prefix), t = $(prefix + 'Cli').value.trim(); $(prefix + 'CliInfo').textContent = c ? 'Client ' + c.numero : t ? 'Nouveau client' : ''; if (c && c.telephone) $(prefix + 'Tel').value = c.telephone; };
  $(prefix + 'Cli').addEventListener('input', maj); maj();
}
// Renvoie le client existant, ou le crée
export async function clientOuCreer(prefix, creer) {
  const c = trouverClient(prefix), nom = $(prefix + 'Cli').value.trim().replace(/\s*\(CL-\d+\)$/, ''), tel = $(prefix + 'Tel').value.trim();
  if (c) { if (tel && tel !== c.telephone) await window.gpSB.from('clients').update({ telephone: tel }).eq('id', c.id); return { client: c }; }
  if (!nom) return { erreur: 'Indiquez le client.' };
  if (!creer) return { nom, tel };
  const r = await window.gpSB.from('clients').insert({ nom, telephone: tel }).select().single();
  if (r.error) return { erreur: 'Client non enregistré : ' + r.error.message };
  window.gpG.clients.push(r.data);
  return { client: r.data, nouveau: true };
}

// Document imprimable (bon, ticket) dans une nouvelle fenêtre
export function imprimer(titre, corps, petit, entete) {
  const w = window.open('', '_blank');
  if (!w) { window.gpG.toast('Autorisez les fenêtres pour ce site afin d’imprimer.'); return; }
  w.document.write('<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>' + esc(titre) + '</title><style>'
    + '@page{size:' + (petit ? '80mm auto;margin:4mm' : 'A4;margin:14mm') + '}body{font:' + (petit ? '12px' : '13px') + '/1.45 Inter,Arial,sans-serif;color:#16202a;margin:0' + (petit ? ';width:72mm' : '') + '}'
    + 'h1{font-size:' + (petit ? '15px' : '20px') + ';color:#1f3266;margin:0}h2{font-size:14px;color:#1f3266;margin:16px 0 6px}.en{border-bottom:3px solid #c92a80;padding-bottom:8px;margin-bottom:12px}.en small{color:#5b6670;display:block}'
    + 'table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:4px 3px;text-align:left;vertical-align:top}th{background:#f3f5fa;font-size:11px;text-transform:uppercase}.r{text-align:right}.tot td{font-weight:800;font-size:14px;border-top:2px solid #1f3266}'
    + '.sig{display:flex;gap:30px;margin-top:26px}.sig div{flex:1;border-top:1px solid #999;padding-top:6px;min-height:70px}.cond{font-size:11px;white-space:pre-line;color:#333}.muted{color:#5b6670}</style></head><body>'
    + (entete != null ? entete : petit
      ? '<div class="en" style="text-align:center"><img src="' + logo() + '" alt="" style="height:44px;display:block;margin:0 auto 4px"><h1>GéoPrisme Ingénierie</h1><small>Géomatique · Topographie · Bâtiment</small><small>Cocody, route d’Abatta, Abidjan</small><small>WhatsApp +225 07 79 02 05 40</small></div>'
      : '<div class="en" style="display:flex;align-items:center;gap:14px"><img src="' + logo() + '" alt="" style="height:62px"><div><h1>GéoPrisme Ingénierie</h1><small>Géomatique · Topographie · Bâtiment</small><small>Cocody, route d’Abatta, Abidjan · WhatsApp +225 07 79 02 05 40 · contact@geoprisme.com</small></div></div>')
    + corps + '<script>window.onload=function(){setTimeout(function(){window.print()},400)}<\/script></body></html>');
  w.document.close();
}
