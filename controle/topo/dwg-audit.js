// Lecture d'un DWG pour l'audit de données : même structure que le lecteur DXF de l'outil
let libre = null;
window.gpDwgAudit = async function (buf) {
  if (!libre) {
    const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js');
    libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type };
  }
  const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG);
  if (!data) throw new Error('format non reconnu');
  const db = libre.lib.convert(data); try { libre.lib.dwg_free(data); } catch (e) { /* rien */ }
  const res = { units: db.header && db.header.INSUNITS != null ? db.header.INSUNITS : null, ents: [], pts: [], layers: {} };
  const P = (o, layer, kind, extra) => { if (o && isFinite(o.x) && isFinite(o.y)) res.pts.push(Object.assign({ x: o.x, y: o.y, z: o.z || 0, layer, kind }, extra || {})); };
  for (const e of db.entities || []) {
    const L = e.layer || '0'; res.layers[L] = (res.layers[L] || 0) + 1;
    switch (e.type) {
      case 'POINT': P(e.position, L, 'point', { name: null, explicit: true }); break;
      case 'INSERT': {
        const pt = { name: null, explicit: true };
        for (const a of e.attribs || []) {
          const tag = String(a.tag || '').toUpperCase(), val = a.text && typeof a.text === 'object' ? a.text.text : a.text;
          if (/^(NOM|NAME|MATRICULE|MAT|PT|POINT|NUM|ID|NO|PTNUM)$/.test(tag) || (!pt.name && val && !isFinite(parseFloat(val)))) pt.name = pt.name || val;
          if (/^(ALT|Z|ALTITUDE|ELEV|COTE)$/.test(tag) && isFinite(parseFloat(val))) pt.attrZ = parseFloat(val);
        }
        P(e.insertionPoint, L, 'bloc', pt); break;
      }
      case 'LINE': P(e.startPoint, L, 'ligne'); P(e.endPoint, L, 'ligne'); break;
      case 'LWPOLYLINE': for (const v of e.vertices || []) P({ x: v.x, y: v.y, z: e.elevation || 0 }, L, 'polyligne'); break;
      case 'POLYLINE2D': case 'POLYLINE3D': for (const v of e.vertices || []) P(v.point || v, L, 'polyligne'); break;
    }
  }
  return res;
};
