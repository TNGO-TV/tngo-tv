import {readFileSync,writeFileSync} from 'node:fs';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';
import { fileURLToPath } from 'node:url';
const {chromium}=await import(process.env.TNGO_PLAYWRIGHT_MODULE || 'playwright');
process.chdir(fileURLToPath(new URL('../../', import.meta.url)));
const filename='app/calendar/calendar-ui.tsx';
const ast=ts.createSourceFile(filename,readFileSync(filename,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const body=ast.statements.filter(n=>!ts.isImportDeclaration(n)).map(n=>n.getFullText(ast)).join('\n');
const code=ts.transpileModule(body,{fileName:filename,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React}}).outputText;
const loadedModule={exports:{}};
new Function('React','Link','CalendarMonthFocus','eventHasImage','RowHeading','exports',code)(React,({children,...props})=>{delete props.prefetch;return React.createElement('a',props,children);},()=>null,()=>false,({title})=>React.createElement('h2',null,title),loadedModule.exports);
const css=readFileSync('app/calendar/calendar.css','utf8');
const browser=await chromium.launch({headless:true,executablePath:process.env.TNGO_CHROMIUM_EXECUTABLE || undefined,args:['--no-sandbox','--disable-dev-shm-usage'],env:{...process.env,TMPDIR:process.cwd()+'/.sites-runtime/tmp'}});
const results=[];
try {
for(const full of [false,true])for(const width of [390,1440,1920]){
 const page=await browser.newPage({viewport:{width,height:1100}});
 const html=renderToStaticMarkup(React.createElement(loadedModule.exports.CalendarSection,{events:[],full,month:'2026-11'}));
 await page.setContent('<style>'+css+'</style>'+html);
 const count=await page.locator('.edEventList > li:visible').count();
 const expected=full?8:width===390?4:5;
 if(count!==expected)throw Error(JSON.stringify({full,width,count,expected}));
 results.push({full,width,visibleRows:count,expected,passed:true});await page.close();
}
}finally{await browser.close();}
writeFileSync('.sites-runtime/calendar-browser-results.json',JSON.stringify({provenance:'Actual CalendarSection rendered through React SSR, actual calendar stylesheet, isolated Chromium document. Link and unrelated navigation helpers replaced. Not whole-page Figma acceptance.',results},null,2)+'\n');
console.log(JSON.stringify(results));
