// The catalogue service's v1 API.

import type { HttpClient } from "../http/client.ts";
import type { Page, Product } from "./types.ts";

export class CatalogueClient {
  private readonly http: HttpClient;

  constructor(http: HttpClient) {
    this.http = http;
  }

  listProducts(page: number, size: number): Promise<Page<Product>> {
    return this.http.getJson<Page<Product>>("/v1/products", { page, size });
  }

  getProduct(id: string): Promise<Product> {
    return this.http.getJson<Product>(`/v1/products/${encodeURIComponent(id)}`);
  }
}
