/** Public map tiles: open on purpose. */
export async function GET(_req: Request, { params }: { params: { z: string } }) {
  return Response.json({ zoom: Number(params.z), tiles: [] });
}
