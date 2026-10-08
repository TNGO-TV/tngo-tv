import assert from "node:assert/strict";
import test from "node:test";
import {readFile} from "node:fs/promises";
import React from "react";
import ts from "typescript";
test("merchandise resets its entire workspace when Clerk account or session changes",async()=>{
 let auth={isLoaded:true,userId:"user_first",sessionId:"session_first"};
 const source=await readFile("app/shop/merchandise-client.tsx","utf8"),ast=ts.createSourceFile("component.tsx",source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const body=ast.statements.filter(node=>!ts.isImportDeclaration(node)).map(node=>node.getFullText(ast)).join("\n");
 const key="__merch_session_"+crypto.randomUUID().replaceAll("-","");
 globalThis[key]={React,Fragment:React.Fragment,useAuth:()=>auth};
 const js=ts.transpileModule("const {React,Fragment,useAuth}=globalThis["+JSON.stringify(key)+"];\n"+body+"\nexport {ClerkMerchandiseSession};",{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.React}}).outputText;
 const {ClerkMerchandiseSession}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));delete globalThis[key];
 const children=React.createElement("div",null,"Private cart state");
 const initial=ClerkMerchandiseSession({children});
 auth={...auth,userId:"user_second"};const changed=ClerkMerchandiseSession({children});assert.notEqual(initial.key,changed.key);
 auth={...auth,sessionId:"session_second"};const newSession=ClerkMerchandiseSession({children});assert.notEqual(changed.key,newSession.key);
 auth={...auth,isLoaded:false};const loading=ClerkMerchandiseSession({children});assert.equal(loading.props.role,"status");assert.notEqual(loading.props.children,children);
});
