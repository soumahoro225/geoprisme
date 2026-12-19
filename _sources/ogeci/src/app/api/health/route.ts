export async function GET() {
  return Response.json({service:"ogeci-geoportal-api",status:"ok",database:"postgresql-postgis",crs:"EPSG:32630"});
}
