// Finds or creates the QA studio owner on the Clerk DEVELOPMENT instance used by the
// isolated test site and prints its user id. Test keys only. Env: TEST_CLERK_SECRET_KEY
const key = process.env.TEST_CLERK_SECRET_KEY?.trim() ?? "";
if (!key.startsWith("sk_test_")) throw new Error("Clerk test secret key required");
export const QA_OWNER_EMAIL = "tngo-qa-owner+clerk_test@example.com";
const api = async (path, init = {}) => {
  const response = await fetch("https://api.clerk.com/v1" + path, { ...init, headers: { authorization: `Bearer ${key}`, "content-type": "application/json" } });
  const body = await response.json();
  if (!response.ok) throw new Error(`Clerk ${path} ${response.status}`);
  return body;
};
let [user] = await api("/users?email_address=" + encodeURIComponent(QA_OWNER_EMAIL));
user ??= await api("/users", { method: "POST", body: JSON.stringify({ email_address: [QA_OWNER_EMAIL], skip_password_requirement: true, first_name: "TNGO", last_name: "QA Owner" }) });
process.stdout.write(user.id);
