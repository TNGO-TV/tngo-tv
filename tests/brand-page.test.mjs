import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const read = (relative) => readFile(new URL(`../${relative}`, import.meta.url), "utf8");

async function load(file, deps = {}) {
  const source = await read(file);
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
  const body = ast.statements.filter((node) => !ts.isImportDeclaration(node)).map((node) => node.getFullText(ast)).join("\n");
  const key = "__brand_page_" + crypto.randomUUID().replaceAll("-", "");
  globalThis[key] = { React, ...deps };
  const js = ts.transpileModule(`const {${Object.keys(globalThis[key]).join(",")}}=globalThis[${JSON.stringify(key)}];\n${body}`, {
    fileName: file,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.React },
  }).outputText;
  try { return await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`); }
  finally { delete globalThis[key]; }
}


const row = ({ title, items }) => items.length ? React.createElement("section", null, React.createElement("h2", null, title), items.map(item=>React.createElement("a",{key:item.id,href:item.href},item.title))) : null;
const {ChannelPage}=await load("app/channels/channel-page.tsx",{
 ChannelRow:row,ChannelFlares:({items})=>row({title:"Flares",items}),
 ChannelPlay:()=>null,BrandFollow:()=>React.createElement("button",null,"Follow"),
});
const empty={slug:"hardy-rifles",name:"Hardy Rifles",films:[],stories:[],flares:[],links:[]};
const render=props=>renderToStaticMarkup(React.createElement(ChannelPage,{...empty,...props}));
test("empty public channels contain no placeholder rows or invented copy",()=>{
 const html=render({});
 assert.match(html,/>Hardy Rifles<\/h1>/);
 assert.doesNotMatch(html,/<h2|<picture|<video|<p[ >]|placeholder|About|Title|Label/);
});
test("real rows preserve film, story, flare, about and link order",()=>{
 const item={id:"approved",title:"Approved asset",href:"/watch/approved"};
 const html=render({films:[item],stories:[item],flares:[item],about:"Brand-supplied text",links:[{href:"https://hardyrifle.com",label:"Website"}]});
 let previous=-1;
 for(const title of ["Films","Stories","Flares","About","Links &amp; contact"]){const next=html.indexOf(">"+title+"</h2>");assert.ok(next>previous,title);previous=next;}
 assert.equal((html.match(/Approved asset/g)||[]).length,3);
});
test("Academy uses the same component with Courses instead of Films",()=>{
 const html=render({kind:"academy",films:[{id:"approved",title:"Approved course",href:"/academy/course"}]});
 assert.match(html,/>Courses<\/h2>/);assert.doesNotMatch(html,/>Films<\/h2>/);
});
test("landscape fallback remains separate from a supplied portrait source",()=>{
 const banner={id:"asset",title:"",image:"/image.webp",srcSet:"/image.webp 1920w",width:1920,height:1080};
 assert.match(render({banner}),/channelBanner hasLandscape/);
 const html=render({banner,phoneBanner:{...banner,image:"/portrait.webp",srcSet:"/portrait.webp 1080w"}});
 assert.match(html,/channelBanner hasPortrait/);assert.match(html,/<source media="\(max-width:767px\)" srcSet="\/portrait.webp 1080w"/);
});
