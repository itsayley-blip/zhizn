const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {makeContext}=require('./parser.test.cjs');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const voice=html.slice(html.indexOf('let voiceParseTimer='),html.indexOf('async function initialize(){'));
const start=html.slice(html.indexOf('async function startListen('),html.indexOf('function capture(){'));
const stop=html.slice(html.indexOf('function stopDict('),html.indexOf('function syncMics('));
const handler=html.slice(html.indexOf("if(a==='qadd'){"),html.indexOf("if(a==='evnew'){"));
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function harness({noStart=false,webkitOnly=false}={}){
 const instances=[],drafts=[],pending=[],fields={qadd:{value:'',focus(){}},cap:{value:'',focus(){}}};
 class Recognition{
  constructor(){instances.push(this)}
  start(){if(!noStart)this.onstart()}
  stop(){this.onend();if(this.finalOnStop)setTimeout(()=>this.result(this.finalOnStop),1)}
  result(parts,index=0){const results=parts.map(([text,final=true])=>{const row=[{transcript:text}];row.isFinal=final;return row});this.onresult({results,resultIndex:index})}
  end(){this.onend()}
 }
 const button={disabled:false,textContent:'Добавить',click(){if(!this.disabled){const promise=context.quickAdd();pending.push(promise);return promise}}};
 const context=makeContext({window:webkitOnly?{webkitSpeechRecognition:Recognition}:{SpeechRecognition:Recognition},document:{getElementById:id=>fields[id],querySelector:()=>button},$:selector=>fields[selector.slice(1)]||{},syncMics(){},toast(){},preview:(box,draft)=>drafts.push(JSON.parse(JSON.stringify(draft))),setTimeout:(fn,ms)=>setTimeout(fn,Math.max(1,Math.round(ms/50))),clearTimeout});
 vm.runInContext("let dict=null,listening=false,listenTo=null,base='';"+stop+start+voice+"\nasync function quickAdd(){const a='qadd',b=document.querySelector('button');"+handler+'}',context);
 return {context,instances,drafts,fields,button,pending,async begin(target='qadd'){await context.startListen(target);return instances.at(-1)},async flush(){await wait(80);await Promise.all(pending)}};
}
function expectSalary(h){assert.ok(h.drafts.length>0,'No preview');const d=h.drafts.at(-1);assert.equal(d.kind,'event');assert.equal(d.t,'Зарплата');assert.equal(d.date,'2026-10-02');assert.equal(d.time,960);assert.equal(h.fields.qadd.value,'завтра в четыре зарплата')}
module.exports=async()=>{
 let tests=0;const test=async(name,fn)=>{await fn();tests++};
 await test('Normal final + end',async()=>{const h=harness(),r=await h.begin();r.result([['завтра в четыре зарплата']]);r.end();await h.flush();expectSalary(h);assert.equal(h.drafts.length,1)});
 await test('Late final after end (Safari ordering)',async()=>{const h=harness(),r=await h.begin();r.end();r.result([['завтра в четыре зарплата']]);await h.flush();expectSalary(h)});
 await test('No onstart event before final',async()=>{const h=harness({noStart:true});const started=h.context.startListen('qadd');await wait(1);const r=h.instances[0];r.result([['завтра в четыре зарплата']]);r.end();await started;await h.flush();expectSalary(h)});
 await test('Interim-only transcript survives end',async()=>{const h=harness(),r=await h.begin();r.result([['завтра в четыре зарплата',false]]);r.end();await h.flush();expectSalary(h)});
 await test('Mixed final and interim in one result',async()=>{const h=harness(),r=await h.begin();r.result([['завтра',true],['в четыре зарплата',false]],1);r.end();await h.flush();expectSalary(h)});
 await test('Repeated final does not duplicate words',async()=>{const h=harness(),r=await h.begin();r.result([['завтра в четыре зарплата']]);r.result([['завтра в четыре зарплата']]);r.end();await h.flush();expectSalary(h);assert.equal(h.drafts.length,1)});
 await test('Revised hypothesis replaces the previous value',async()=>{const h=harness(),r=await h.begin();r.result([['завтра в четыре собака',false]]);r.result([['завтра в четыре зарплата']]);r.end();await h.flush();expectSalary(h)});
 await test('resultIndex preserves earlier final segments',async()=>{const h=harness(),r=await h.begin();r.result([['завтра',true],['в четыре',true],['зарплата',true]],2);r.end();await h.flush();expectSalary(h)});
 await test('Manual Add waits for final emitted while stopping',async()=>{const h=harness(),r=await h.begin();r.result([['завтра в четыре',false]]);r.finalOnStop=[['завтра в четыре зарплата']];const adding=h.button.click();await h.flush();await adding;expectSalary(h);assert.equal(h.drafts.length,1)});
 await test('Partial updates do not append duplicates',async()=>{const h=harness(),r=await h.begin();r.result([['завтра',false]]);r.result([['завтра в четыре',false]]);r.result([['завтра в четыре зарплата']]);r.end();await h.flush();expectSalary(h)});
 await test('Typed prefix retained once',async()=>{const h=harness();h.fields.qadd.value='завтра';const r=await h.begin();r.result([['в четыре зарплата']]);r.end();await h.flush();expectSalary(h)});
 await test('WebKit-prefixed API',async()=>{const h=harness({webkitOnly:true}),r=await h.begin();r.result([['завтра в четыре зарплата']]);r.end();await h.flush();expectSalary(h)});
 await test('Capture textarea stays separate from quick-add',async()=>{const h=harness(),r=await h.begin('cap');r.result([['завтра в четыре зарплата']]);r.end();await h.flush();assert.equal(h.fields.cap.value,'завтра в четыре зарплата');assert.equal(h.drafts.length,0)});
 await test('Text-only Add uses the same parser',async()=>{const h=harness();h.fields.qadd.value='завтра в четыре зарплата';await h.button.click();expectSalary(h)});
 return `${tests} speech/quick-add scenarios passed, including late final, partials and stop-before-parse`;
};
if(require.main===module)module.exports().then(console.log).catch(error=>{console.error(error);process.exitCode=1});
