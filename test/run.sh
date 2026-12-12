#!/bin/sh
# Local test: a fake service (ok / slow / down), two check runs (the second reads the first back), and the page.
set -e
cd "$(dirname "$0")/.."
node -e '
require("http").createServer((q, r) => {
  if (q.url.startsWith("/down")) return r.writeHead(503).end("no");
  if (q.url.startsWith("/slow")) return setTimeout(() => r.end("TydalWorks Vault"), 4300);
  if (q.url.startsWith("/site/")) { const f = require("path").join("site", q.url.slice(6).split("?")[0] || "index.html"); try { return r.end(require("fs").readFileSync(f)); } catch { return r.writeHead(404).end(); } }
  r.end("TydalWorks Vault");
}).listen(4299);' &
SRV=$!
sleep 1
STATE_URL= RETRY_AFTER=100 CHECKS=test/checks.json OUT=site/data/state.json node check.mjs
STATE_URL=http://127.0.0.1:4299/site/data/state.json RETRY_AFTER=100 CHECKS=test/checks.json OUT=site/data/state.json node check.mjs
node -e 'const s=require("./site/data/state.json");const c=Object.fromEntries(s.components.map(x=>[x.id,x]));
const a=(x,m)=>{if(!x){console.error("FAIL",m);process.exit(1)}};
a(c["vault-site"].status==="up","site up");a(c["vault-api"].status==="slow","api slow");a(c["vault-pay"].status==="down","pay down");
a(Object.values(c["vault-pay"].days)[0][0]===2&&Object.values(c["vault-pay"].days)[0][1]===2,"two runs counted");
a(c["vault-pay"].recent.length===2,"recent kept");a(s.outages.length===1&&!s.outages[0].end,"one open outage");console.log("state ok")'
kill $SRV
