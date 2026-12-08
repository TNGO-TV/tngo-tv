import { getD1 } from "../../db";
import { defaultHomepage, type HomepageContent } from "../domain/homepage";
import {
  HomepageInputError,
  homepageAssetIds,
  validateHomepage,
} from "../domain/homepage-validation";
import { wroteRow } from "./d1-changes";
export type HomepageRow = {
  draft_json: string;
  published_json: string | null;
  version: number;
  published_version: number | null;
  updated_by: string;
  updated_at: string;
  published_at: string | null;
};
export async function readHomepageRow() {
  return getD1()
    .prepare(
      "SELECT draft_json,published_json,version,published_version,updated_by,updated_at,published_at FROM homepage_documents WHERE organization_id='org_tngo'",
    )
    .first<HomepageRow>();
}
export async function publicHomepage() {
  const row = await readHomepageRow();
  return row?.published_json ? validateHomepage(JSON.parse(row.published_json)) : defaultHomepage;
}
export async function homepageWorkspace() {
  const row = await readHomepageRow();
  return {
    draft: row ? validateHomepage(JSON.parse(row.draft_json)) : defaultHomepage,
    version: row?.version ?? 0,
    publishedVersion: row?.published_version ?? 0,
    publishedAt: row?.published_at ?? null,
    hasUnpublishedChanges: !row?.published_json || row.draft_json !== row.published_json,
  };
}
async function checkAssets(content: HomepageContent) {
  for (const id of homepageAssetIds(content)) {
    const asset = await getD1()
      .prepare(
        "SELECT id FROM media_assets WHERE id=? AND organization_id='org_tngo' AND kind='partner_banner_image' AND status='ready' AND storage_key IS NOT NULL",
      )
      .bind(id)
      .first();
    if (!asset)
      throw new HomepageInputError("An image is unavailable. Upload it to this workspace first.");
  }
}
export async function mutateHomepage(input: Record<string, unknown>, actor: string) {
  const version = input.expectedVersion;
  if (!Number.isSafeInteger(version) || Number(version) < 0)
    throw new HomepageInputError("Reload the editor before saving.");
  const action = input.action;
  if (!["save", "publish"].includes(String(action)))
    throw new HomepageInputError("Choose save or publish.");
  const db = getD1(),
    now = new Date().toISOString();
  let statement: D1PreparedStatement;
  if (action === "save") {
    const content = validateHomepage(input.content);
    await checkAssets(content);
    const json = JSON.stringify(content);
    statement =
      Number(version) === 0
        ? db
            .prepare(
              "INSERT OR IGNORE INTO homepage_documents (organization_id,draft_json,version,updated_by,updated_at) VALUES ('org_tngo',?,1,?,?)",
            )
            .bind(json, actor, now)
        : db
            .prepare(
              "UPDATE homepage_documents SET draft_json=?,version=version+1,updated_by=?,updated_at=? WHERE organization_id='org_tngo' AND version=?",
            )
            .bind(json, actor, now, version);
  } else {
    if (input.publishConfirmed !== true || input.rightsConfirmed !== true)
      throw new HomepageInputError(
        "Review the draft and confirm content rights before publishing.",
      );
    const row = await readHomepageRow();
    if (!row || row.version !== version)
      throw new HomepageInputError("The draft changed. Reload before publishing.", 409);
    const content = validateHomepage(JSON.parse(row.draft_json));
    await checkAssets(content);
    statement = db
      .prepare(
        "UPDATE homepage_documents SET published_json=draft_json,published_version=version,version=version+1,published_by=?,published_at=?,updated_by=?,updated_at=? WHERE organization_id='org_tngo' AND version=?",
      )
      .bind(actor, now, actor, now, version);
  }
  const result = await db.batch([
    statement,
    db
      .prepare(
        "INSERT INTO audit_events (id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at) SELECT ?,'org_tngo',?,?,'homepage','homepage',?,?,? WHERE changes()=1",
      )
      .bind(
        `audit_${crypto.randomUUID()}`,
        actor,
        `homepage.${action}`,
        crypto.randomUUID(),
        JSON.stringify({ fromVersion: version }),
        now,
      ),
  ]);
  if (!wroteRow(result[0]))
    throw new HomepageInputError(
      "Another editor changed this draft. Your changes are still here; reload to compare before saving.",
      409,
    );
  return homepageWorkspace();
}
