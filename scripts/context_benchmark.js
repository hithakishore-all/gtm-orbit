// Grades answers against context/benchmark.json.   cd orbit && npm run benchmark
//   npm run benchmark                          grade the built-in engine
//   npm run benchmark -- --answers file.json   grade another assistant: [{"id":"B01","status":"answered","metric":"pipeline_coverage","value":1.18}, ...]
// status is answered, not_defined or which_one.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.resolve(p), 'utf8'));
const C = require('../orbit/lib/context'), Q = require('../orbit/lib/quota');

const at = process.argv.indexOf('--answers');
const answers = at > 0 ? read(process.argv[at + 1]) : null;
const quota = Q.compute(read(path.join(root, 'orbit/mock/quota.json')), { queue: read(path.join(root, 'orbit/mock/fixtures.json')).queue });
const g = C.grade(read(path.join(root, 'orbit/mock/context.json')), quota, answers);
for (const r of g.rows) console.log(`${r.ok ? 'pass' : 'FAIL'}  ${r.id}  ${r.ask}${r.ok ? '' : `  (wanted ${r.status} ${r.value ?? ''}, got ${r.got_status} ${r.got_value ?? ''})`}`);
console.log(`\n${g.passed} of ${g.total} correct`);
process.exitCode = g.passed === g.total ? 0 : 1;
