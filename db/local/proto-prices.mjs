// Prints the prototype's product prices (id, wholesalePrice, perCarton) so they
// can be compared with what the seed carries.
import fs from 'node:fs';
const html = fs.readFileSync('design/prototype/admin.html', 'utf8');
const m = html.match(/var data=JSON\.parse\(JSON\.stringify\((\{.*?\})\)\);/s);
if (!m) throw new Error('seed json not found');
const data = JSON.parse(m[1]);
for (const [id, p] of Object.entries(data.products)) {
  console.log([id, p.perCarton, p.factoryPrice, p.wholesalePrice, p.name].join('\t'));
}
