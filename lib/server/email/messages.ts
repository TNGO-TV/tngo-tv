import { sesTransport,type SesEnvironment } from './ses';
import type { TemplateInput } from './layout';
import { template as template0 } from './templates/invite';
import { template as template1 } from './templates/welcome';
import { template as template2 } from './templates/email-verification';
import { template as template3 } from './templates/course-receipt';
import { template as template4 } from './templates/upload-published';
import { template as template5 } from './templates/upload-needs-changes';
import { template as template6 } from './templates/feedback-received';
export const emailTemplates={'invite':template0,'welcome':template1,'email-verification':template2,'course-receipt':template3,'upload-published':template4,'upload-needs-changes':template5,'feedback-received':template6};
export async function sendTngoEmail(env:SesEnvironment,kind:keyof typeof emailTemplates,input:TemplateInput){return sesTransport(env).send(emailTemplates[kind](input));}
