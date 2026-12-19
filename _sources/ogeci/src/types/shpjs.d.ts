declare module "shpjs" {
  type GeoJsonFeatureCollection={type:"FeatureCollection";features:unknown[]};
  export default function parseShapefile(input:ArrayBuffer|ArrayBufferView):Promise<GeoJsonFeatureCollection|GeoJsonFeatureCollection[]>;
}
