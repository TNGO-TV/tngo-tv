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
        "SELECT 1 FROM organization_memberships WHERE organization_id='org_tngo' AND user_email=? AND status='active' AND role IN ('owner','platform_owner')",
      )
      .bind(user.email.trim().toLowerCase())
      .first())
  )
    notFound();
  const rows = (
    await getD1()
      .prepare(
        "SELECT id,email,kind,message,status,email_status,created_at FROM course_leads WHERE organization_id='org_tngo' ORDER BY created_at DESC LIMIT 500",
      )
      .all<{
        id: string;
        email: string;
        kind: string;
        message: string;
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
                <th>Email</th>
                <th>Kind</th>
                <th>Message</th>
                <th>Status</th>
                <th>Email status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td>{l.email}</td>
                  <td>{l.kind}</td>
                  <td>{l.message}</td>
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
