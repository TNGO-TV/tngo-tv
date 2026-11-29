export function CheckoutButton({ destination }: { destination: string }) {
  return (
    <form
      method="post"
      action={"/sign-up/checkout?" + new URLSearchParams({ return_to: destination })}
    >
      <button className="invitationButton" type="submit">
        Checkout
      </button>
    </form>
  );
}
