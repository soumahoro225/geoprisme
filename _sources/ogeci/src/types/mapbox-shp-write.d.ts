declare module "@mapbox/shp-write" {
  type FeatureCollection={type:"FeatureCollection";features:Array<{type:"Feature";id?:string;properties:Record<string,unknown>;geometry:unknown}>};
  type Options={folder?:string;filename?:string;outputType?:"blob"|"base64"|"arraybuffer";compression?:"STORE"|"DEFLATE";types?:{point?:string;polygon?:string;polyline?:string}};
  export function zip(geojson:FeatureCollection,options?:Options):Promise<Blob|ArrayBuffer|string>;
}
