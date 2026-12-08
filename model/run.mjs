import fs from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {buildModel,evaluateCandidate,selfTest} from "./core.mjs";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const input={};
for(const dir of ["constraints","entities","sources"])for(const name of fs.readdirSync(path.join(root,dir))){if((dir==="sources"&&name.endsWith(".txt"))||(dir!=="sources"&&name.endsWith(".tsv")))input[dir+"/"+name]=fs.readFileSync(path.join(root,dir,name),"utf8")}
const c=JSON.parse(fs.readFileSync(path.join(root,"model/curation.v0.1.json"),"utf8"));
const model=buildModel(input,c),args=process.argv.slice(2);
let result=model.report;
if(args[0]==="--graph")result=model.graph;
else if(args[0]==="--candidate"&&args[1])result=evaluateCandidate(model,JSON.parse(fs.readFileSync(args[1],"utf8")));
else if(args[0]==="--test")result={passed:selfTest(model,evaluateCandidate),counts:model.report.counts,audit:model.report.audit};
else if(args[0]==="--audit")result=model.report.audit;
else if(args.length)throw Error("Usage: node model/run.mjs [--graph|--candidate FILE|--test|--audit]");
console.log(JSON.stringify(result,null,2));
