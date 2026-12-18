/* Extraction du texte des fichiers déposés dans la GED, pour la recherche plein texte. Tout se fait dans le navigateur. */
const MAX = 40 * 1048576;
const ext = n => (n.match(/\.([a-z0-9]+)$/i) || [])[1]?.toLowerCase() || '';
const net = s => s.replace(/\s+/g, ' ').trim();
function xmlTexte(x) {
  return x.replace(/<\/(w:p|a:p|text:p|row|si|tr)>/g, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function charger(src) { return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = ko; document.head.appendChild(s); }); }
async function jszip() { if (!window.JSZip) await charger(new URL('../dt/vendor/jszip.min.js', import.meta.url).href); return window.JSZip; }
function decode(buf) { try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); } }

async function pdf(buf, st) {
  if (!window.pdfjsLib) await charger(new URL('./vendor/pdfjs/pdf.min.js', import.meta.url).href);
  window.pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
  const doc = await window.pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise, out = [];
  for (let i = 1; i <= Math.min(doc.numPages, 300); i++) {
    if (st && i % 10 === 1) st('Lecture du PDF, page ' + i + ' / ' + doc.numPages + '…');
    const c = await (await doc.getPage(i)).getTextContent(); out.push(c.items.map(t => t.str).join(' '));
  }
  return out.join('\n');
}
async function office(buf, e) {
  const z = await (await jszip()).loadAsync(buf), noms = Object.keys(z.files);
  const pris = noms.filter(n => e === 'docx' ? /^word\/(document|header\d*|footer\d*|footnotes)\.xml$/.test(n)
    : e === 'xlsx' ? /^xl\/(sharedStrings|worksheets\/sheet\d+)\.xml$/.test(n)
    : e === 'pptx' ? /^ppt\/slides\/slide\d+\.xml$/.test(n) : /^content\.xml$/.test(n));
  let t = ''; for (const n of pris) t += xmlTexte(await z.file(n).async('string')) + '\n';
  return t;
}
function rtf(s) { return s.replace(/\\'([0-9a-f]{2})/gi, (_, h) => new TextDecoder('windows-1252').decode(new Uint8Array([parseInt(h, 16)]))).replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode(n < 0 ? +n + 65536 : +n)).replace(/\\par[d]?/g, '\n').replace(/\\[a-z]+-?\d* ?/gi, ' ').replace(/[{}]/g, ' '); }

let libre = null;
async function plan(buf, e, st) {
  const D = await import('../dt/dt-core.js?v=4');
  let M;
  if (e === 'dwg') {
    if (!libre) { st && st('Chargement du lecteur DWG (une seule fois)…'); const mod = await import('../dt/vendor/libredwg/dist/libredwg-web.js'); libre = { lib: await mod.LibreDwg.create(new URL('../dt/vendor/libredwg/wasm', import.meta.url).href), T: mod.Dwg_File_Type }; }
    st && st('Lecture des textes du DWG…');
    const data = libre.lib.dwg_read_data(new Uint8Array(buf), libre.T.DWG); if (!data) return '';
    const db = libre.lib.convert(data); try { libre.lib.dwg_free(data); } catch (x) { /* rien */ }
    M = D.fromLibreDwg(db);
  } else M = D.parseDXF(buf);
  const vus = new Set(), out = [];
  for (const t of M.texts || []) { const s = net(String(t.s).replace(/\\[A-Za-z][^;]*;|\\P|[{}]/g, ' ')); if (s && !vus.has(s)) { vus.add(s); out.push(s); } }
  for (const p of M.points || []) for (const k of ['MAT', 'COD']) { const v = p.a && p.a[k] ? String(p.a[k]) : ''; if (v && !vus.has(v)) { vus.add(v); out.push(v); } }
  return 'Calques : ' + Object.keys(M.layers || {}).join(' ') + '\n' + out.join(' ');
}

export async function extraire(f, st) {
  if (f.size > MAX) return '';
  const e = ext(f.name), buf = await f.arrayBuffer();
  try {
    if (e === 'pdf') return net(await pdf(buf, st));
    if (['docx', 'xlsx', 'pptx', 'odt', 'ods', 'odp'].includes(e)) return net(await office(buf, e));
    if (e === 'dwg' || e === 'dxf') return net(await plan(buf, e, st));
    if (e === 'rtf') return net(rtf(decode(buf)));
    if (['txt', 'csv', 'tsv', 'xml', 'kml', 'gml', 'json', 'geojson', 'md', 'html', 'htm'].includes(e)) return net(xmlTexte(decode(buf)));
  } catch (err) { console.warn('GED : texte non lu pour ' + f.name, err); }
  return '';
}
