// Writes the files AI agents look for, and a Markdown copy of every page that stays the same between releases.
// Pages that change all day get theirs from server/mcp/pages.mjs when someone asks.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { aiFiles } from '../server/mcp/files.mjs';
import { resourceGroups } from '../src/data/link-resources.mjs';
import { publicPagePaths } from '../src/data/public-pages.mjs';
import { livePage, MARKDOWN_NOTE } from '../src/lib/markdown-pages.mjs';
import { pageMarkdown } from '../src/lib/page-markdown.mjs';

const files = aiFiles();
for (const path of [...publicPagePaths, ...resourceGroups.map(group => '/tools/' + group.slug)]) {
  if (livePage(path) || files[path + '.md']) continue;
  const text = pageMarkdown(await readFile(`dist${path}/index.html`, 'utf8'), path);
  if (!text) throw new Error(`${path} has no title or main part to turn into Markdown.`);
  files[path + '.md'] = `${text}\n${MARKDOWN_NOTE}\n`;
}
for (const [path, text] of Object.entries(files)) {
  await mkdir(dirname('dist' + path), { recursive: true });
  await writeFile('dist' + path, text);
}
console.log(`${Object.keys(files).length} files for AI agents`);
