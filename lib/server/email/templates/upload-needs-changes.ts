import { emailLayout,type TemplateInput } from '../layout';
/** OWNER TO CONFIRM */
export const template=(input:TemplateInput)=>emailLayout(input,'Your upload needs changes','Review upload');
