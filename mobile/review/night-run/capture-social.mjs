import { chromium } from '../../../.review-tools/node_modules/playwright/index.mjs';
const browser=await chromium.launch({headless:true,executablePath:'/home/ammosync/.cache/ms-playwright/chromium_headless_shell-1243/chrome-headless-shell-linux64/chrome-headless-shell',args:['--no-sandbox']});
try {
 for(const width of [390,1440]){
  const page=await browser.newPage({viewport:{width,height:844}});
  await page.route(/https:\/\/(?:tngotv\.com|tngo\.tv)\//,route=>route.abort('blockedbyclient'));
  page.on('pageerror',error=>console.log('pageerror',error.message));
  await page.goto('http://127.0.0.1:8088'); await page.getByTestId('home-screen').waitFor();
  await page.getByRole('button',{name:'Hit',exact:true}).click();
  await page.getByTestId('social-feed').waitFor();await page.waitForTimeout(400);
  await page.screenshot({path:`mobile/review/night-run/social-feed-${width}.png`});
  for(const [name,slug] of [['New Flare','social-create'],['Discover','social-discover'],['Notifications','social-notifications'],['Profile','social-profile']]){
   await page.getByRole('tab',{name,exact:true}).last().click();await page.waitForTimeout(400);
   await page.screenshot({path:`mobile/review/night-run/${slug}-${width}.png`});
  }
  await page.close();
 }
} finally {await browser.close();}
