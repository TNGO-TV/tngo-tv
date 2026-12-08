/** Runs immediately after the server-rendered dialog. The visitor can enter using
 * the keyboard or pointer while the rest of the page is still downloading. */
export function nativeBrandsEntry() {
  const gate = document.querySelector<HTMLDialogElement>("#brands-root dialog.age");
  const button = gate?.querySelector("button");
  if (!gate || !button) return;
  try {
    if (sessionStorage.getItem("tngo-age-confirmed") === "yes") {
      window.tngoAgeConfirmed = true;
      gate.close();
      return;
    }
  } catch {
    /* Keep entry available when storage is disabled. */
  }

  gate.addEventListener("cancel", (event) => event.preventDefault());
  gate.close();
  button.disabled = false;
  gate.showModal();
  gate.querySelector<HTMLElement>("h1")?.focus({ preventScroll: true });
  button.addEventListener(
    "click",
    () => {
      window.tngoAgeConfirmed = true;
      try {
        sessionStorage.setItem("tngo-age-confirmed", "yes");
      } catch {
        /* Page-local consent still applies. */
      }
      if (typeof document !== "undefined" && typeof location !== "undefined")
        document.cookie = `tngo_age=1; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
      gate.close();
      document.querySelector<HTMLElement>(".siteBrand")?.focus({ preventScroll: true });
    },
    { once: true },
  );
}
