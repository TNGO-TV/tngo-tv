import { emailLayout,type TemplateInput } from '../layout';
/** OWNER TO CONFIRM */
export const template=(input:TemplateInput)=>emailLayout(input,'Feedback received','Open TNGO');
