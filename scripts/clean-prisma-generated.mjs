import fs from 'node:fs';
import path from 'node:path';

const root = 'src/generated/prisma';

let files = 0;
let lines = 0;

function walk(dir) {

  for (const entry of fs.readdirSync(
    dir, {withFileTypes:true}
  )) {

    const file = path.join(dir,entry.name);

    if(entry.isDirectory()) {
      walk(file);
      continue;
    }

    if(!file.endsWith('.ts')) continue;

    const original = fs.readFileSync(file,'utf8');

    const matches = original.match(
      /[ \t]+(?=\r?\n|$)/g
    );

    if(!matches) continue;

    const cleaned = original.replace(
      /[ \t]+(?=\r?\n|$)/g,
      ''
    );

    fs.writeFileSync(file,cleaned,'utf8');

    files++;
    lines += matches.length;
  }
}

walk(root);

console.log('PASS: Generated Prisma whitespace cleaned');
console.log('Files fixed:',files);
console.log('Whitespace lines fixed:',lines);
console.log('DATABASE UNCHANGED');