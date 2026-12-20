import { LeadsContent } from "./leads-content";
import "./leads.css";
import { getD1 } from "../../../db";
import { requireCustomerUser } from "../../customer-auth";
import { ownerIdentityAllowed } from "../../../lib/server/customer-context";
import { notFound } from "next/navigation";
export default async function AcademyLeads() {
  const user = await requireCustomerUser("/studio/leads");
  if (!ownerIdentityAllowed(user.email, user.accountUserId)) notFound();
  if (
    !(await getD1()
      .prepare(
        "SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND account_user_id=? AND status='active' AND role IN ('owner','platform_owner')",
      )
      .bind(user.accountUserId)
      .first())
  )
    notFound();
  const rows = (
    await getD1()
      .prepare(
        "SELECT id,account_user_id,kind,status,email_status,created_at FROM course_leads WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 500",
      )
      .all<{
        id: string;
        account_user_id: string | null;
        kind: string;
        status: string;
        email_status: string;
        created_at: string;
      }>()
  ).results;
  return (
    <LeadsContent>
      {rows.length > 0 ? (
        <div className="studioLeadsTable" role="region" aria-label="Academy leads" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th>Account</th>
                <th>Kind</th>
                <th>Application reference</th>
                <th>Status</th>
                <th>Notification status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{l.account_user_id ?? "Unbound account"}</td>
                  <td>{l.kind}</td>
                  <td>{l.id}</td>
                  <td>{l.status}</td>
                  <td>{l.email_status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="studioLeadsEmpty">No one has asked about a course yet.</p>
      )}
    </LeadsContent>
  );
}
