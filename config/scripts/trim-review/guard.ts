import { z } from 'zod'
import { readFileSync } from 'node:fs'
const src = readFileSync('src/main/provider-process/provider-ownership-journal.ts','utf8')
const a = src.indexOf('const UUID_PATTERN'), b = src.indexOf('const startups')
const js = new Bun.Transpiler({loader:'ts'}).transformSync(src.slice(a,b)+'\nexport {parseProviderOwnershipRecord}').replace(/export\s*\{[^}]*\};?/,'')
const parse = new Function('isRecord', js+';return parseProviderOwnershipRecord')((v:any)=>typeof v==='object'&&v!==null&&!Array.isArray(v))
const row=z.object({pid:z.number().int().min(2),ppid:z.number().int().min(0),pgid:z.number().int().min(1),startedAt:z.string().min(1).max(255),startResolution:z.enum(['clock-tick','microsecond','second'])})
const rec=z.object({version:z.literal(1),nonce:z.string().uuid(),hostname:z.string().max(255),statePath:z.string().max(4096),bootId:z.string().min(1).max(255),owner:row,leader:row,watcher:row,pgid:z.number().int().min(2)})
const E='😀', strs=(m:number)=>['','a','a'.repeat(m),'a'.repeat(m+1),E.repeat(m>>1),E.repeat((m>>1)+1),E.repeat(m),E.repeat(m)+'a',E.repeat(m-1)+'a','\ud800'.repeat(m),'\ud800'.repeat(m+1),'\udc00\ud800'.repeat(m>>1)+'aa','\ud800'+E.repeat(m-1),'\ud800'+E.repeat(m),null,undefined,1,[],{}]
const nums=[-1,0,1,2,3,1.5,NaN,Infinity,-0,2**53-1,2**53,1e300,'2',null,undefined]
const uu=['550e8400-e29b-41d4-a716-446655440000','550E8400-E29B-41D4-A716-446655440000','00000000-0000-0000-0000-000000000000','ffffffff-ffff-ffff-ffff-ffffffffffff','FFFFFFFF-ffff-ffff-ffff-ffffffffffff','550e8400-e29b-91d4-a716-446655440000','550e8400-e29b-41d4-c716-446655440000','550e8400-e29b-41d4-a716-446655440000\n','',null,1]
const r=()=>({pid:5,ppid:1,pgid:5,startedAt:'x',startResolution:'second'}); const base=():any=>({version:1,nonce:uu[0],hostname:'h',statePath:'/s',bootId:'b',owner:r(),leader:r(),watcher:r(),pgid:5})
const F:any={version:[1,2,'1',null,undefined],nonce:uu,hostname:strs(255),statePath:strs(4096),bootId:strs(255),pgid:nums}
const R:any={pid:nums,ppid:nums,pgid:nums,startedAt:strs(255),startResolution:['second','clock-tick','microsecond','x',null,undefined]}
const muts:((o:any)=>void)[]=[]
for(const k in F)for(const v of F[k]){muts.push(o=>{o[k]=v});} for(const k in F)muts.push(o=>{delete o[k]})
for(const w of ['owner','leader','watcher']){for(const k in R)for(const v of R[k])muts.push(o=>{if(o[w]&&typeof o[w]==="object")o[w][k]=v});for(const v of [null,undefined,[],1,'x'])muts.push(o=>{o[w]=v})} muts.push(o=>{o.extra=1;o.owner&&typeof o.owner==="object"&&(o.owner.extra=2)})
let n=0,diff=0,ok=0; const cmp=(o:any)=>{n++;const z1=rec.safeParse(o);const g=parse(o);if(z1.success)ok++;if(z1.success!==(g!==null)||(g&&JSON.stringify(Object.entries(z1.data!).sort())!==JSON.stringify(Object.entries(g).sort()))){diff++;if(diff<5)console.log('DIFF',z1.success,JSON.stringify(o).slice(0,200))}}
for(const v of [null,1,[],'x',{},undefined])cmp(v); for(const m of muts){const o=base();m(o);cmp(o)} for(const m of muts)for(const m2 of muts){const o=base();m(o);m2(o);cmp(o)}
console.log({n,ok,diff})
