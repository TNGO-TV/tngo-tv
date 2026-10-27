import {submitCreatorBetaApplication} from "../../../../lib/server/creator-beta-onboarding";
export async function GET(){return Response.json({mode:"apply"},{headers:{"cache-control":"no-store"}});}
export const POST=submitCreatorBetaApplication;
