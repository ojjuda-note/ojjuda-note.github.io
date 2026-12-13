const fs = require('node:fs');
const path = require('node:path');
const patch = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const root = process.argv[3];
const file = path.join(root, 'games/festival-schedule/events.json');
const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
if (doc.events.length !== 929 || patch.expectedEventCount !== 949) throw new Error('Unexpected source event count');
const byId = new Map(doc.events.map(row => [row.id, row]));
for (const [id, change] of Object.entries(patch.updates)) {
  const row = byId.get(id); if (!row) throw new Error('Missing update target: ' + id);
  if (change.sourceUrl && row.sourceUrl && change.sourceUrl !== row.sourceUrl) {
    row.verificationSources = [...new Set([...(row.verificationSources || []), row.sourceUrl])];
  }
  for (const [key, value] of Object.entries(change)) {
    if (key === 'verificationSources') row.verificationSources = [...new Set([...(row.verificationSources || []), ...value])];
    else row[key] = value;
  }
}
const additions = [...patch.additions, ...patch.imported];
for (const row of additions) {
  if (!row.id || byId.has(row.id)) throw new Error('Duplicate or missing event ID: ' + row.id);
  byId.set(row.id, row); doc.events.push(row);
}
if (doc.events.length !== patch.expectedEventCount || byId.size !== patch.expectedEventCount) throw new Error('Unexpected resulting event count: ' + doc.events.length);
doc.updatedAt = '2026-12-13';
fs.writeFileSync(file, JSON.stringify(doc, null, 2) + String.fromCharCode(10));
process.stdout.write(JSON.stringify({count:doc.events.length,added:additions.length,updated:Object.keys(patch.updates).length,updatedAt:doc.updatedAt}) + String.fromCharCode(10));
