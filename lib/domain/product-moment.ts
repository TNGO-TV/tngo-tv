export type ProductMoment = {
  id: string;
  start_ms: number;
  end_ms: number;
  product: {
    sku: string;
    name: string;
    price: { amount: string; currency: string };
    delivery: string;
    image_url: string | null;
    detail_url: string | null;
  };
  add_to_cart_url: string;
};
