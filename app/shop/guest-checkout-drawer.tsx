type Props = {
  productId: string;
  productTitle: string;
  priceMinor: number;
  currency: string;
  disabled: boolean;
};

export function GuestCheckoutDrawer(_props: Props) {
  return <p role="status">Guest checkout is currently unavailable.</p>;
}
