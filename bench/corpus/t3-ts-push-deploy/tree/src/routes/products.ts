// /v1/products and /v1/products/:id. Product ids are opaque strings.

import { parsePage } from "../util/pagination.ts";
import type { PageLimits } from "../util/pagination.ts";
import type { CatalogueService } from "../catalogue/service.ts";
import type { AppRequest, AppResponse } from "./types.ts";

export function productRoutes(service: CatalogueService, limits: PageLimits) {
  return {
    list: async (req: AppRequest): Promise<AppResponse> => {
      const { page, size } = parsePage(req.query, limits);
      return { status: 200, body: await service.list(page, size) };
    },
    get: async (_req: AppRequest, params: Record<string, string>): Promise<AppResponse> => ({
      status: 200,
      body: await service.get(params.id),
    }),
  };
}
