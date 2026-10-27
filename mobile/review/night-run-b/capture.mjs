import {chromium} from '../../../.review-tools/node_modules/playwright/index.mjs';
const browser=await chromium.launch({headless:true,executablePath:'/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
try{
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await page.route(/https:\/\/(?:tngotv\.com|tngo\.tv)\//,r=>r.abort('blockedbyclient'));
  page.on('pageerror',e=>console.log('pageerror',e.message));
  await page.goto('http://127.0.0.1:8089');
  await page.getByTestId('invitations-screen').waitFor();
  if(await page.getByTestId('home-screen').count() || await page.getByTestId('invitation-protected-content').count())throw Error('Initial gate mounted protected content');
  await page.screenshot({path:`mobile/review/night-run-b/gate-${width}.png`});
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await page.getByTestId('sign-in-screen').waitFor();
  await page.screenshot({path:`mobile/review/night-run-b/sign-in-unavailable-${width}.png`});
  await page.close();
 }
}finally{await browser.close();}
