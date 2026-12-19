export type ParcelStatus = "Bornée" | "Validée" | "En étude";
export type Parcel = { id:string; reference:string; locality:string; areaM2:number; status:ParcelStatus; updatedAt:string; centroid:{latitude:number;longitude:number} };
export type ParcelCollection = { data:Parcel[]; meta:{source:"demonstration"|"shapefile"|"postgis";count:number} };

export type ParcelGeometry={type:"Polygon"|"MultiPolygon";coordinates:number[][][]|number[][][][]};
export type ParcelFeature={
  type:"Feature";
  id:string;
  geometry:ParcelGeometry;
  properties:{
    reference:string;
    ilot:string;
    lot:string;
    locality:string;
    areaM2:number;
    status:ParcelStatus;
    landUse:string;
    operation:string;
    approved:string;
    expertGeo?:string|null;
    centroid:[number,number];
  };
};
export type IlotFeature={
  type:"Feature";
  id:string;
  geometry:ParcelGeometry;
  properties:{reference:string;numero:string;areaM2:number};
};
export type ParcelFeatureCollection={type:"FeatureCollection";features:ParcelFeature[];ilots:IlotFeature[];meta:{count:number;ilotCount:number;crs:string}};
export type MapLot={id:string;reference:string;ilot:string;lot:string;area:number;landUse:string;operation:string;approved:string;expertGeo:string;status:ParcelStatus;locality:string;centroid:[number,number];latLngs:[number,number][];geometry:ParcelGeometry};
export type MapData={meta:{lotCount:number;ilotCount:number;crs:string};lots:MapLot[]};
export type ParcelFilterOptions={experts:string[];approvals:string[];operations:string[]};
