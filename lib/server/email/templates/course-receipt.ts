import { emailLayout,type TemplateInput } from '../layout';
/** OWNER TO CONFIRM */
export const template=(input:TemplateInput)=>emailLayout(input,'Your course receipt','My learning');
