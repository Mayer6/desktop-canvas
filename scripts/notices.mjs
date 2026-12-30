import { readFile, writeFile } from 'node:fs/promises';
const content = [
  'Desktop Canvas · Third-party notices\n\nThe following licenses apply to the components listed below.',
];
for (const dep of ['react', 'react-dom', 'scheduler', 'lucide-react']) {
  const info = JSON.parse(await readFile('node_modules/' + dep + '/package.json', 'utf8'));
  content.push(
    info.name +
      ' ' +
      info.version +
      '\n' +
      '='.repeat(56) +
      '\n\n' +
      (await readFile('node_modules/' + dep + '/LICENSE', 'utf8')).trim(),
  );
}
await writeFile('THIRD-PARTY-NOTICES.txt', content.join('\n\n') + '\n');
