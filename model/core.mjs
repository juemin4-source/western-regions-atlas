// Western regions, version 0.1.0
export function buildModel(input,c){
 const parse=s=>{const l=s.trimEnd().split(/\r?\n/),h=l.shift().split("\t");return l.map((line,i)=>{const a=line.split("\t");if(a.length!==h.length)throw Error("TSV width at "+(i+2));return Object.fromEntries(h.map((k,j)=>[k,a[j]]))})};
 const layer=id=>id.startsWith("HHS")?"HHS":id.startsWith("HS")?"HS":id.startsWith("XN")?"XN":"SJ";
 const evidence=["SHIJI_123","SHIJI_110","HANSHU_096A","HOUHANSHU_088"].flatMap(n=>parse(input[`constraints/${n}.tsv`]).map(x=>({...x,layer:layer(x.id),table:`constraints/${n}.tsv`})));
 const by=new Map(evidence.map(x=>[x.id,x]));if(by.size!==evidence.length)throw Error("duplicate IDs");
 const req=id=>{if(!by.has(id))throw Error("unknown "+id);return by.get(id)};
 const placeholders=evidence.filter(x=>!x.subject&&!x.relation&&!x.object);
 const fam=new Map();for(const [f,ids] of c.families)for(const id of ids){req(id);if(fam.has(id))throw Error("duplicate family "+id);fam.set(id,f)}
 const dependency=x=>fam.get(x.id)||(x.original_text?`${x.source}:${x.local_line}:${x.original_text}`:`unresolved:${x.id}`);
 const audit={matched:0,mismatch:[],notLoaded:[],unanchored:[],placeholders:placeholders.map(x=>x.id)};
 for(const x of evidence){if(!x.original_text){if(x.subject)audit.unanchored.push(x.id);continue}const p="sources/"+(x.source==="HANSHU_096A_opening"?"HANSHU_096A_opening_excerpt":x.source)+".txt";if(typeof input[p]!=="string"){audit.notLoaded.push({id:x.id,path:p});continue}const l=input[p].split(/\r?\n/)[Number(x.local_line)-1];if(l?.includes(x.original_text))audit.matched++;else audit.mismatch.push({id:x.id,path:p,line:x.local_line})}
 const entities=["HANSHU_096A_countries","HOUHANSHU_088_countries","HANSHU_096A_xihou","HANSHU_096A_kangju_kings"].flatMap(n=>parse(input[`entities/${n}.tsv`]).map(x=>({...x,layer:layer(x.entity_id),entityType:n.includes("xihou")?"xihou":n.includes("kings")?"subordinate_king":"polity_record",table:`entities/${n}.tsv`})));
 const en=new Map(entities.map(x=>[`${x.layer}:${x.name}`,x])),eid=new Map(entities.map(x=>[x.entity_id,x]));if(eid.size!==entities.length)throw Error("duplicate entity IDs");
 const record=(id,type,extra={})=>{const x=req(id);return {id,type,layer:x.layer,period:x.event_period||"资料时期待核",source:x.source,line:x.local_line||x.logical_line,rawSubject:x.subject,rawRelation:x.relation,rawObject:x.object,original:x.original_text||null,status:x.status,dependency:dependency(x),...extra}};
 const directions=c.directions.map(([id,a,bearing,b,mode])=>record(id,"direction",{a,b,bearing,mode}));
 const typed=Object.entries(c.types).flatMap(([type,ids])=>ids.map(id=>record(id,type)));
 const routes=c.routes.map(([id,nodes])=>record(id,"ordered_route",{nodes,a:nodes[0],b:nodes.at(-1)}));
 const metric=[],deferred=[];
 for(const x of evidence.filter(x=>["HS","HHS"].includes(x.layer))){
   const m=/^(?:(东北|西北|东南|西南|东|西|北|南))?(?:至|通|接|去|距|行)?(\d+)里$/.exec(x.relation);if(!m)continue;
   const a=en.get(`${x.layer}:${x.subject}`),b=en.get(`${x.layer}:${x.object}`);
   if(!a||!b||a.entity_id===b.entity_id){deferred.push(x.id);continue}
   metric.push(record(x.id,"metric_route_candidate",{a:a.name,b:b.name,aId:a.entity_id,bId:b.entity_id,value:Number(m[2]),unit:"里",bearing:m[1]||null,mode:"route"}))
 }
 for(const x of metric.filter(x=>x.bearing&&!directions.some(d=>d.id===x.id&&d.a===x.a&&d.b===x.b)))directions.push({...x,type:"direction"});
 const selected=new Set([...directions,...typed,...routes,...metric].map(x=>x.id));
 const count={evidence:evidence.length,placeholders:placeholders.length,populated:evidence.length-placeholders.length,entityRecords:entities.length,normalizedEvidence:selected.size,indexOnly:evidence.length-placeholders.length-selected.size,directionRelations:directions.length,metricRouteCandidates:metric.length,metricDeferred:deferred.length,orderedRoutes:routes.length};
 const report={version:c.version,base:c.base,counts:count,audit:{matched:audit.matched,notLoaded:audit.notLoaded.length,mismatch:audit.mismatch,unanchored:audit.unanchored.length,placeholders:audit.placeholders},metricDeferred:deferred,anchorChecks:[],pairDisagreements:[],axisCycles:[],alternatePaths:[],crossEra:[],hypotheses:c.hypotheses.map(([name,ids])=>({name,ids:ids.map(id=>req(id).id),state:"unknown: no candidate localization supplied"}))};
 const sign=(d,k)=>k==="x"?(d.includes("东")?1:d.includes("西")?-1:0):(d.includes("北")?1:d.includes("南")?-1:0);
 const invert=d=>d.replace(/[东西南北]/g,x=>({东:"西",西:"东",南:"北",北:"南"}[x]));
 const spatial=directions.filter(x=>["relative","adjacency","route"].includes(x.mode));
 const pairs=new Map();
 for(const e of spatial){const f=e.a<=e.b,k=JSON.stringify([e.layer,...(f?[e.a,e.b]:[e.b,e.a])]);if(!pairs.has(k))pairs.set(k,[]);pairs.get(k).push({id:e.id,bearing:f?e.bearing:invert(e.bearing)})}
 for(const [k,v] of pairs)if(new Set(v.map(x=>x.bearing)).size>1)report.pairDisagreements.push({pair:JSON.parse(k),items:v,note:"方位词不同不等于严格符号冲突"});
 for(const layer of ["SJ","HS","HHS"])for(const axis of ["x","y"]){
  const es=spatial.filter(e=>e.layer===layer&&sign(e.bearing,axis)).map(e=>({id:e.id,from:sign(e.bearing,axis)>0?e.a:e.b,to:sign(e.bearing,axis)>0?e.b:e.a}));
  const seen=new Set();for(const e of es){const q=[{n:e.to,p:[]}],visited=new Set([e.to]);for(let i=0;i<q.length;i++){const x=q[i];if(x.n===e.from){const chain=[e,...x.p],k=chain.map(y=>y.id).sort().join("|");if(!seen.has(k)){seen.add(k);report.axisCycles.push({layer,axis,chain,state:"conditional_conflict"})}break}for(const f of es.filter(y=>y.from===x.n&&!visited.has(y.to))){visited.add(f.to);q.push({n:f.to,p:[...x.p,f]})}}}
 }
 const keys={HS:["chang_an_li","protectorate_li","yangguan_li"],HHS:["luoyang_li","changshi_li"]},num=x=>/^\d+$/.test(x||"")?Number(x):null;
 for(const e of metric){const a=eid.get(e.aId),b=eid.get(e.bId);for(const k of keys[e.layer]){const da=num(a[k]),db=num(b[k]);if(da===null||db===null)continue;const diff=Math.abs(da-db);report.anchorChecks.push({id:e.id,layer:e.layer,a:e.a,b:e.b,anchor:k,distances:[da,db],route:e.value,diff,excess:Math.max(0,diff-e.value),state:diff>e.value?"conditional_conflict":"necessary_condition_pass",evidence:[e.id,`${a.entity_id}.${k}`,`${b.entity_id}.${k}`]})}}
 for(const l of ["HS","HHS"]){
  const es=metric.filter(e=>e.layer===l).map(e=>({id:e.id,a:e.aId,b:e.bId,v:e.value}));
  for(const e of entities.filter(e=>e.layer===l))for(const k of keys[l]){const v=num(e[k]);if(v!==null&&v>0)es.push({id:`${e.entity_id}.${k}`,a:e.entity_id,b:`${l}:anchor:${k}`,v})}
  for(let i=0;i<es.length;i++){const e=es[i],ds=new Map([[e.a,0]]),prev=new Map(),done=new Set();for(;;){let u=null,best=Infinity;for(const [n,v] of ds)if(!done.has(n)&&v<best){u=n;best=v}if(u===null||u===e.b||best>=e.v)break;done.add(u);for(let j=0;j<es.length;j++){if(j===i)continue;const f=es[j],n=f.a===u?f.b:f.b===u?f.a:null;if(n!==null&&best+f.v<(ds.get(n)??Infinity)){ds.set(n,best+f.v);prev.set(n,{from:u,id:f.id})}}}if((ds.get(e.b)??Infinity)<e.v){const path=[];let n=e.b;while(n!==e.a){const p=prev.get(n);if(!p)throw Error("path reconstruction");path.unshift(p.id);n=p.from}report.alternatePaths.push({layer:l,id:e.id,recorded:e.v,alternative:ds.get(e.b),excess:e.v-ds.get(e.b),witness:path,state:"conditional_conflict"})}}
 }
 for(const b of entities.filter(x=>x.layer==="HHS"&&/^HS-C\d{3}$/.test(x.west_han_candidate||""))){const a=eid.get(b.west_han_candidate);if(!a)continue;const d1=num(a.chang_an_li),d2=num(b.luoyang_li);report.crossEra.push({candidate:[a.entity_id,b.entity_id],names:[a.name,b.name],seats:[a.seat,b.seat],houses:[a.houses,b.houses],population:[a.population,b.population],capitalDelta:d1!==null&&d2!==null?d2-d1:null,state:"continuity_candidate_not_identity"})}
 const nodes=new Map(),node=(l,name)=>{const id=`${l}:${name}`;if(!nodes.has(id))nodes.set(id,{id,layer:l,label:name,entityRecord:en.get(id)?.entity_id??null,kind:en.get(id)?.entityType??"unresolved_text_referent",modernCoordinates:null});return id};
 const edges=[...directions,...typed,...routes,...metric].map((e,i)=>({...e,edgeId:`M${String(i+1).padStart(4,"0")}`,from:node(e.layer,e.a||e.rawSubject),to:node(e.layer,e.b||e.rawObject),...(e.nodes?{routeNodes:e.nodes.map(n=>node(e.layer,n))}:{})}));
 Object.assign(count,{nodes:nodes.size,edges:edges.length,anchorTests:report.anchorChecks.length,anchorConflicts:report.anchorChecks.filter(x=>x.state==="conditional_conflict").length,alternatePathConflicts:report.alternatePaths.length,pairDisagreements:report.pairDisagreements.length,axisCycles:report.axisCycles.length});
 return {report,graph:{version:c.version,base:c.base,nodes:[...nodes.values()],edges,entities,evidence:evidence.map(x=>({...x,normalization:selected.has(x.id)?"selected":"index_only",dependencyCandidate:dependency(x)}))}};
}

export function evaluateCandidate(model,candidate){
 const points=candidate.points||{},lengths=candidate.routeLengthsLi||{},manual=candidate.observations||{},valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite),results=[],groups=new Map(),counts={};
 const sign=(d,k)=>k===0?(d.includes("东")?1:d.includes("西")?-1:0):(d.includes("北")?1:d.includes("南")?-1:0);
 for(const e of model.graph.edges){let state="unknown",reason="无候选观测";const a=points[e.from],b=points[e.to];if(e.type==="direction"){
 if(["relative","adjacency","route"].includes(e.mode)&&valid(a)&&valid(b)&&candidate.acceptPointApproximation===true){state=[0,1].every(k=>!sign(e.bearing,k)||sign(e.bearing,k)*(b[k]-a[k])>0)?"fit_conditional":"conflict_conditional";reason="同层区域代表点的严格符号近似"}else if(valid(a)&&valid(b))reason="未启用代表点近似或此边语义不能由代表点判定";
 }else if(e.type==="metric_route_candidate"&&Object.hasOwn(lengths,e.id)){const v=lengths[e.id],t=candidate.liTolerance??0;if(!Number.isFinite(v)||v<0||!Number.isFinite(t)||t<0)throw Error("invalid distance/tolerance");state=Math.abs(v-e.value)<=t?"fit_conditional":"conflict_conditional";reason="候选自报同单位同端点路线，容差="+t;
 }else if(Object.hasOwn(manual,e.id)){const m=manual[e.id];if(!m||!["fit","conflict","unknown"].includes(m.state)||!m.reason)throw Error("invalid observation");state=m.state==="unknown"?"unknown":m.state+"_user_observation";reason=m.reason}
 const result={edgeId:e.edgeId,id:e.id,dependency:e.dependency,layer:e.layer,state,reason};results.push(result);counts[state]=(counts[state]||0)+1;if(!groups.has(e.dependency))groups.set(e.dependency,{dependency:e.dependency,ids:new Set(),states:new Set()});const g=groups.get(e.dependency);g.ids.add(e.id);g.states.add(state)}
 return {candidateId:candidate.id||"unnamed",assumptions:{pointApproximation:candidate.acceptPointApproximation===true,liTolerance:candidate.liTolerance??0},counts,results,dependencyGroups:[...groups.values()].map(g=>({dependency:g.dependency,ids:[...g.ids],states:[...g.states]})),warning:"不计算总分或独立证据数；未知保留。坐标由候选输入，非历史定位结果。"};
}

export function selfTest(model,evaluateCandidate){
 const a=(x,m)=>{if(!x)throw Error(m)};
 a(model.report.counts.evidence===1672,"evidence");a(model.report.counts.placeholders===8,"placeholders");a(model.report.counts.entityRecords===96,"entity records");
 a(model.report.anchorChecks.some(x=>x.id==="HS186"&&x.anchor==="protectorate_li"&&x.excess===2636),"Puli-Shule");a(model.report.anchorChecks.some(x=>x.id==="HS435"&&x.anchor==="protectorate_li"&&x.excess===1976),"Shache-Shule");a(model.report.anchorChecks.some(x=>x.id==="HS133"&&x.anchor==="chang_an_li"&&x.state==="necessary_condition_pass"),"south road");
 a(evaluateCandidate(model,{}).results.every(x=>x.state==="unknown"),"missing not fit");
 const toy=evaluateCandidate(model,{acceptPointApproximation:true,points:{"SJ:康居":[0,0],"SJ:奄蔡":[-1,1]},routeLengthsLi:{HS435:560}});
 a(toy.results.some(x=>x.id==="R034"&&x.state==="fit_conditional"),"direction");a(toy.results.some(x=>x.id==="HS435"&&x.state==="fit_conditional"),"metric");
 a(evaluateCandidate(model,{acceptPointApproximation:true,points:{"SJ:康居":[0,0],"SJ:奄蔡":[1,-1]}}).results.some(x=>x.id==="R034"&&x.state==="conflict_conditional"),"reverse");
 return 10
}
