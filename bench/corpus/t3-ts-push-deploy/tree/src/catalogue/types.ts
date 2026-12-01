// The API's JSON shapes. Field names are camelCase and match the upstream
// catalogue service's own, one to one.

export interface Product {
  id: string;
  name: string;
  category: string;
  /** Integer minor units (pence, cents). */
  priceMinor: number;
  /** ISO 4217. */
  currency: string;
}

export interface StockLevel {
  productId: string;
  available: number;
}

/** A product as the shop sees it: `available` is null when the stock service has no record. */
export interface ProductView extends Product {
  available: number | null;
  inStock: boolean | null;
}

export interface Page<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}
