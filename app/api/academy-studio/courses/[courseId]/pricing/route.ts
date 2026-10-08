import { getD1 } from "../../../../../../db";
import { AcademyStudioInputError, academyStudioError, readAcademyStudioJson, requireAcademyCourse } from "../../../../../../lib/server/academy-studio";
import { requestId } from "../../../../../../lib/server/request";

type Context = { params: Promise<{ courseId: string }> };
export async function PATCH(request: Request, context: Context) {
  const { courseId } = await context.params;
  const auth = await requireAcademyCourse(request,courseId,"brand_editor",{sameOrigin:true});
  if (auth.response) return auth.response;
  try {
    const input=await readAcademyStudioJson<Record<string,unknown>>(request,8192);
    const version=input.expectedVersion;
    if(!Number.isSafeInteger(version) || version !== auth.course.version || auth.course.status !== "draft") throw new AcademyStudioInputError("PRICING_LOCKED","Refresh the course and return it to draft before changing pricing.",409);
    if(!["free","paid"].includes(String(input.accessModel)) || input.currency !== "USD" || typeof input.priceMinor !== "number" || !Number.isSafeInteger(input.priceMinor) || input.priceMinor < 0 || (input.accessModel === "free" ? input.priceMinor !== 0 : input.priceMinor < 1)) throw new AcademyStudioInputError("PRICING_INVALID","Choose free access or a positive USD price with no more than two decimal places.");
    const db=getD1();const mutation=crypto.randomUUID();const now=new Date().toISOString();
    // Snapshot the old values in the same transaction as the versioned price mutation.
    const results=await db.batch([
      db.prepare(`INSERT INTO audit_events(id,organization_id,actor_email,action,entity_type,entity_id,request_id,payload_json,created_at)
        SELECT ?,'org_tngo',?,'academy.course.pricing_changed','academy_course',programme_id,?,
        json_object('previousAccessModel',access_model,'previousPriceMinor',price_minor,'previousCurrency',currency,
          'accessModel',?,'priceMinor',?,'currency','USD','accountUserId',?,'expectedVersion',version),?
        FROM academy_courses WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?`)
        .bind(mutation,auth.principal.actor,requestId(request),input.accessModel,input.priceMinor,auth.principal.accountUserId,now,courseId,version),
      db.prepare(`UPDATE academy_courses SET access_model=?,price_minor=?,currency='USD',version=version+1,updated_by=?,updated_at=?,last_mutation_id=?
        WHERE programme_id=? AND organization_id='org_tngo' AND status='draft' AND version=?`)
        .bind(input.accessModel,input.priceMinor,auth.principal.actor,now,mutation,courseId,version),
    ]);
    if(results[1].meta.changes !== 1) throw new AcademyStudioInputError("PRICING_CHANGED","The course changed. Refresh before saving pricing.",409);
    return Response.json({course:{id:courseId,version:Number(version)+1}},{headers:{"cache-control":"private, no-store"}});
  }catch(reason){return academyStudioError(reason);}
}
