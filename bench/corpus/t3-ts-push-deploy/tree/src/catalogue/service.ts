// Joins a catalogue page with the stock levels of its products. The
// catalogue page may be cached; stock levels are read on every request.

import { TtlCache } from "./cache.ts";
import type { CatalogueClient } from "./catalogueClient.ts";
import type { StockClient } from "../stock/stockClient.ts";
import type { Page, Product, ProductView } from "./types.ts";

export interface CatalogueServiceOptions {
  showOutOfStock: boolean;
  cacheTtlSeconds: number;
  now?: () => number;
}

export class CatalogueService {
  private readonly catalogue: CatalogueClient;
  private readonly stock: StockClient;
  private readonly showOutOfStock: boolean;
  private readonly pages: TtlCache<Page<Product>>;

  constructor(catalogue: CatalogueClient, stock: StockClient, options: CatalogueServiceOptions) {
    this.catalogue = catalogue;
    this.stock = stock;
    this.showOutOfStock = options.showOutOfStock;
    this.pages = new TtlCache(options.cacheTtlSeconds, options.now);
  }

  async list(page: number, size: number): Promise<Page<ProductView>> {
    const products = await this.pages.getOrLoad(`${page}:${size}`, () => this.catalogue.listProducts(page, size));
    const levels = await this.stock.levels(products.items.map((p) => p.id));
    const items = products.items.map((p) => view(p, levels.get(p.id)));
    return {
      ...products,
      items: this.showOutOfStock ? items : items.filter((item) => item.inStock !== false),
    };
  }

  async get(id: string): Promise<ProductView> {
    const product = await this.catalogue.getProduct(id);
    const levels = await this.stock.levels([id]);
    return view(product, levels.get(id));
  }
}

function view(product: Product, available: number | undefined): ProductView {
  if (available === undefined) return { ...product, available: null, inStock: null };
  return { ...product, available, inStock: available > 0 };
}
