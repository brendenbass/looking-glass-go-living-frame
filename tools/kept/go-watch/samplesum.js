// Per playlist index from the sampler alone: mean decoded/s and drawn/s (gpujob/2), skipping the first
// sample after a change; when each index began (first sample seen), and round lengths (01 to 01).
const fs=require("fs"); const L=fs.readFileSync(process.argv[2],"utf8").split("\n");
const s=L.map(l=>l.match(/^(\d\d):(\d\d):(\d\d\.\d\d) idx=(\d+) dec=([\d.]+)\/s gpujob=([\d.]+)\/s cmafree=([\d.]+)MB memavail=(\d+)MB players=(\d+) gpushared=(\S*) bufs=(.*)$/)).filter(Boolean)
 .map(m=>({t:+m[1]*3600+ +m[2]*60+ +m[3],idx:+m[4],dec:+m[5],gpu:+m[6],cma:+m[7],ma:+m[8],np:+m[9],sh:m[10],bufs:m[11].trim()}));
const per={}, starts=[]; let prev=null;
for (const x of s){ if(prev&&x.idx===prev.idx){const p=(per[x.idx]??={dec:0,gpu:0,n:0,bufs:new Set(),sh:new Set()}); p.dec+=x.dec;p.gpu+=x.gpu;p.n++;p.bufs.add(x.bufs);p.sh.add(x.sh);} if(!prev||x.idx!==prev.idx) starts.push([x.idx,x.t]); prev=x; }
for (const k of Object.keys(per).sort()) { const p=per[k]; console.log(k, "decoded", (p.dec/p.n).toFixed(1), "drawn", (p.gpu/p.n/2).toFixed(1), "| bufs", [...p.bufs].join(" / "), "| gpu shared", [...p.sh].join(" / ")); }
const r0=starts.filter(x=>x[0]===0).map(x=>x[1]); console.log("01 starts (s of day, UTC):", r0.map(t=>new Date(t*1000).toISOString().slice(11,22)).join(" "), "| rounds:", r0.slice(1).map((t,i)=>(t-r0[i]).toFixed(1)).join(", "));
console.log("players", [...new Set(s.map(x=>x.np))].join(","), "| CmaFree MB min/max", Math.min(...s.map(x=>x.cma)), Math.max(...s.map(x=>x.cma)), "| MemAvailable min MB", Math.min(...s.map(x=>x.ma)));
console.log("starts:", starts.map(([i,t])=>i+"@"+new Date(t*1000).toISOString().slice(14,22)).join(" "));
