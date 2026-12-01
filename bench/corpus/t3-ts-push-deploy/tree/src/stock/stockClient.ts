// The stock service's v2 API: levels for many products in one call.

import type { HttpClient } from "../http/client.ts";
import type { StockLevel } from "../catalogue/types.ts";

export class StockClient {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  /** Available units by product id; a product the stock service has no record of is absent. */
  async levels(productIds: string[]): Promise<Map<string, number>> {
    if (productIds.length === 0) return new Map();
    const body = await this.http.postJson<{ levels: StockLevel[] }>("/v2/levels", { productIds });
    return new Map(body.levels.map((level) => [level.productId, level.available]));
  }
}
