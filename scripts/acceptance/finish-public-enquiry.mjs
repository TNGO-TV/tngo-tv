import {runPublicFramework} from './support/public-framework.mjs';
await runPublicFramework('FINISH-PUBLIC-enquiry',async({contextFor,check})=>{
 for(const width of [1440,390]){
  const {context,page,visit}=await contextFor(width);const requests=[];let pending;
  await page.route('**/api/v1/channels/hardy-rifles/contact-enquiries',route=>{requests.push({body:route.request().postDataJSON(),key:route.request().headers()['idempotency-key']});pending=route;});
  await visit('/manufacturers/hardy-rifles#hardy-contact');
  await page.locator('.brandContactDetails summary').click();
  const form=page.locator('.brandContactForm'),submit=form.getByRole('button',{name:/Send enquiry/});
  await submit.click();check(`${width}: empty native validation sends nothing and identifies name`,requests.length===0&&await form.locator('[name=name]').evaluate(el=>el===document.activeElement&&!el.validity.valid));
  await form.getByLabel('Your name',{exact:true}).fill('Public fixture');await form.getByLabel('Your email',{exact:true}).fill('invalid');await submit.click();
  check(`${width}: invalid email remains local`,requests.length===0&&await form.locator('[name=replyEmail]').evaluate(el=>el.validity.typeMismatch));
  await form.getByLabel('Your email',{exact:true}).fill('public.fixture@example.test');await form.getByLabel('Subject',{exact:true}).fill('Local acceptance');await form.getByLabel('Message',{exact:true}).fill('Isolated enquiry acceptance message.');
  await submit.click();check(`${width}: explicit consent required before any request`,requests.length===0&&await form.locator('[name=consentConfirmed]').evaluate(el=>el.validity.valueMissing));
  const fields=['name','replyEmail','enquiryRoute','country','subject','message','consentConfirmed'];
  await form.locator('[name=name]').focus();
  for(let i=0;i<fields.length;i++){check(`${width}: keyboard focus reaches labelled ${fields[i]}`,await form.locator(`[name=${fields[i]}]`).evaluate(el=>el===document.activeElement&&Boolean(el.labels?.length)));await page.keyboard.press('Tab');}
  check(`${width}: keyboard order ends at submit and skips honeypot`,await submit.evaluate(el=>el===document.activeElement));
  await form.locator('[name=consentConfirmed]').focus();await page.keyboard.press('Space');check(`${width}: keyboard consent is visibly checked`,await form.locator('[name=consentConfirmed]').isChecked()&&await form.locator('[name=consentConfirmed]').evaluate(el=>getComputedStyle(el).appearance!=='none'));
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');await page.getByRole('button',{name:/Submitting securely/}).waitFor();await page.keyboard.press('Enter');
  check(`${width}: pending prevents duplicate submission`,requests.length===1&&await form.getByRole('button').isDisabled());
  const first=requests[0];check(`${width}: request retains existing consent and routing contract`,first.body.consentConfirmed===true&&first.body.name==='Public fixture'&&first.body.replyEmail==='public.fixture@example.test'&&first.body.website===''&&Boolean(first.body.routeId)&&Boolean(first.key));
  await pending.fulfill({status:503,json:{message:'Isolated processing unavailable'}});await form.getByRole('alert').waitFor();
  check(`${width}: failed submit retains values and consent`,await form.getByLabel('Your name',{exact:true}).inputValue()==='Public fixture'&&await form.getByLabel('Message',{exact:true}).inputValue()==='Isolated enquiry acceptance message.'&&await form.locator('[name=consentConfirmed]').isChecked()&&!(await submit.isDisabled()));
  await submit.focus();await page.keyboard.press('Enter');await page.getByRole('button',{name:/Submitting securely/}).waitFor();
  check(`${width}: retry preserves the idempotency key and payload`,requests.length===2&&requests[1].key===first.key&&JSON.stringify(requests[1].body)===JSON.stringify(first.body));
  await pending.fulfill({status:200,json:{reference:'LOCAL-FIXTURE-RECEIPT'}});await form.getByRole('status').waitFor();
  check(`${width}: success gives a receipt and clears the submitted form`,(await form.getByRole('status').innerText()).includes('LOCAL-FIXTURE-RECEIPT')&&await form.getByLabel('Your name',{exact:true}).inputValue()===''&&!(await form.locator('[name=consentConfirmed]').isChecked()));
  await page.addStyleTag({content:'html {font-size:200% !important}'});
  check(`${width}: resized form has no horizontal document overflow`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await context.close();
 }
});
