// Lists the packages (and repo .ts files) loaded when main.ts, cli.ts and showCode.ts are imported (none runs).
import { createRequire } from "node:module";
const root = process.argv[2];
for (const f of ["main.ts", "cli.ts", "showCode.ts"]) await import(`${root}/homekit/src/goFrame/${f}`);
const req = createRequire(import.meta.url);
const pk = new Set();
for (const k of Object.keys(req.cache)) {
  const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(k);
  if (m) pk.add(m[1]);
}
console.log(`packages loaded: ${pk.size}`);
console.log([...pk].sort().join(" "));
