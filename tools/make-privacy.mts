// Writes the privacy notice as a web page, from the same texts the app shows.
// The stores ask for a public address for it. Run: node tools/make-privacy.mts
import { mkdirSync, writeFileSync } from 'node:fs';
import { t } from '../src/i18n/es.ts';
import { privacyOwner } from '../src/lib/privacy.ts';

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const { responsible, contact } = privacyOwner;
const body = t.privacy
  .sections(responsible, contact)
  .map((section) => `<h2>${escape(section.title)}</h2>\n<p>${escape(section.body)}</p>`)
  .join('\n');

mkdirSync(new URL('../docs/tiendas/', import.meta.url), { recursive: true });
writeFileSync(
  new URL('../docs/tiendas/privacidad.html', import.meta.url),
  `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t.privacy.title} · Ligas Basketball</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:640px;margin:0 auto;padding:16px}</style>
</head>
<body>
<h1>${t.privacy.title} · Ligas Basketball</h1>
<p>${t.privacy.updated}</p>
${body}
</body>
</html>
`,
);

if (responsible.startsWith('[') || contact.startsWith('[')) {
  console.warn('Faltan el responsable o el correo en src/lib/privacy.ts.');
}
