#!/usr/bin/env node
// Regenerates THIRD_PARTY_NOTICES.md from the installed packages' licence files and the bundled fonts.
import fs from 'node:fs';
import path from 'node:path';

const PKGS = ['harfbuzzjs', 'bidi-js', 'clipper-lib', 'earcut', 'fflate', 'three'];
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : '');
const licenseFile = (dir) =>
  ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md', 'LICENCE']
    .map((f) => path.join(dir, f))
    .find((f) => fs.existsSync(f));

let out = `# Third-party notices\n\nNameForge bundles the following software and fonts. Their licences require this notice to travel with the app.\n\n## Software\n\n`;
for (const name of PKGS) {
  const dir = path.join('node_modules', name);
  const pkg = JSON.parse(read(path.join(dir, 'package.json')));
  const lic = licenseFile(dir);
  out += `### ${name} ${pkg.version}\n\nLicence: ${pkg.license}${pkg.homepage ? ` · ${pkg.homepage}` : ''}\n\n${lic ? '```\n' + read(lic) + '\n```\n' : '_(no licence file shipped; see the project homepage)_\n'}\n`;
}
const fonts = JSON.parse(read('assets/fonts/fonts.json'));
out += `## Fonts\n\nAll fonts are licensed under the SIL Open Font License 1.1 (full text next to each font in \`assets/fonts/licenses/\`). They are embedded unmodified.\n\n`;
for (const f of fonts)
  out += `- **${f.name}** — ${f.copyright} · [licence](assets/fonts/licenses/${f.id}-OFL.txt)\n`;
fs.writeFileSync('THIRD_PARTY_NOTICES.md', out + '\n');
console.log('THIRD_PARTY_NOTICES.md', (out.length / 1024).toFixed(0), 'KB');
