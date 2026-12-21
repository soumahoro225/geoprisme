// Envoie le lot choisi vers les outils de l'onglet Foncier de GéoPrisme (dossier technique, certificat de localisation).
// Un petit plan DXF (UTM 30N, EPSG:32630) est construit avec le lot, ses voisins et les îlots, puis transmis
// par le stockage local du navigateur (même site) à /controle/#foncier, qui le charge et sélectionne le lot.
import proj4 from "proj4";
import type { MapLot, IlotFeature, ParcelFeature } from "./domain";

const UTM30 = "+proj=utm +zone=30 +datum=WGS84 +units=m +no_defs";
const toUtm = (lon: number, lat: number) => proj4("EPSG:4326", UTM30, [lon, lat]) as [number, number];
const rings = (g: { type: string; coordinates: unknown }) => (g.type === "Polygon" ? [(g.coordinates as number[][][])[0]] : (g.coordinates as number[][][][]).map(p => p[0]));
const f = (v: number) => v.toFixed(3);

function poly(layer: string, ring: number[][]) {
  const pts = ring.map(([lon, lat]) => toUtm(lon, lat));
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  return ["0", "LWPOLYLINE", "8", layer, "90", String(pts.length), "70", "1", ...pts.flatMap(([x, y]) => ["10", f(x), "20", f(y)])].join("\n");
}
function text(layer: string, s: string, x: number, y: number, h: number) {
  return ["0", "TEXT", "8", layer, "10", f(x), "20", f(y), "40", h.toFixed(2), "1", s].join("\n");
}
function centre(ring: number[][]) { const p = ring.map(([lon, lat]) => toUtm(lon, lat)); let a = 0, cx = 0, cy = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length], k = x1 * y2 - x2 * y1; a += k; cx += (x1 + x2) * k; cy += (y1 + y2) * k; } return a ? [cx / (3 * a), cy / (3 * a)] as [number, number] : p[0]; }

export function envoyerVersFoncier(outil: "dt" | "cl", lot: MapLot, lots: MapLot[]) {
  const ilots = ((window as unknown as { __ogeciIlots?: IlotFeature[] }).__ogeciIlots) || [];
  const [lat0, lon0] = lot.centroid, R = 300; // mètres autour du lot
  const proche = (lat: number, lon: number) => Math.abs(lat - lat0) * 111000 < R && Math.abs(lon - lon0) * 111000 * Math.cos(lat0 * Math.PI / 180) < R;
  const ents: string[] = [];
  // tous les lots de la base (la liste affichée peut être filtrée par la recherche)
  const tous = ((window as unknown as { __ogeciLots?: ParcelFeature[] }).__ogeciLots) || [];
  const liste = tous.length ? tous.map(ft => ({ id: ft.id, lot: ft.properties.lot, geometry: ft.geometry, lat: ft.properties.centroid[1], lon: ft.properties.centroid[0] }))
    : lots.map(l => ({ id: l.id, lot: l.lot, geometry: l.geometry, lat: l.centroid[0], lon: l.centroid[1] }));
  if (!liste.some(l => l.id === lot.id)) liste.push({ id: lot.id, lot: lot.lot, geometry: lot.geometry, lat: lot.centroid[0], lon: lot.centroid[1] });
  for (const l of liste) {
    if (l.id !== lot.id && !proche(l.lat, l.lon)) continue;
    for (const r of rings(l.geometry)) { ents.push(poly("LOTS", r)); const [x, y] = centre(r); if (l.lot && l.lot !== "—") ents.push(text("NUM_LOT", l.lot, x, y, 1.5)); }
  }
  for (const il of ilots) {
    const rs = rings(il.geometry); const r0 = rs[0]; if (!r0) continue;
    if (!r0.some(([lon, lat]) => proche(lat, lon))) continue;
    for (const r of rs) ents.push(poly("ILOTS", r));
    const n = il.properties.numero; if (n) { const [x, y] = centre(r0); ents.push(text("NUM_ILOT", n, x + 4, y + 4, 2.5)); }
  }
  const dxf = ["0", "SECTION", "2", "ENTITIES", ...ents, "0", "ENDSEC", "0", "EOF", ""].join("\n");
  const point = centre(rings(lot.geometry)[0]);
  const paquet = { t: Date.now(), outil, nom: `OGECI_${lot.reference || "lot"}.dxf`, dxf, point, lot: lot.lot !== "—" ? lot.lot : "", ilot: lot.ilot !== "—" ? lot.ilot : "", localite: lot.locality && !/non renseign/i.test(lot.locality) ? lot.locality : "", reference: lot.reference };
  localStorage.setItem("gp-ogeci-envoi", JSON.stringify(paquet));
  // dossier technique : outil des géomètres-experts (registre national) ; certificat : outil Foncier de GéoPrisme
  window.top!.location.href = outil === "dt" ? "/ogeci-dt/" : "/controle/#foncier";
}
