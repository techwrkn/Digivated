// One request to the public API, written for a terminal, for JavaScript and for Python.
// The reference is built with it, and its language switch writes the others in the browser.
import { SANDBOX } from '../../server/mcp/limits.mjs';

export const LANGUAGES = { curl: 'curl', js: 'JavaScript', python: 'Python' };
const BASE = 'https://digivated.com/api/v1';

export const requestUrl = ({ path, query, sandbox }) => (sandbox ? SANDBOX.api : BASE) + path + (query && Object.keys(query).length ? '?' + new URLSearchParams(query) : '');
const lines = value => JSON.stringify(value, null, 2);
const inShell = value => `'${value.replaceAll("'", "'\\''")}'`;
const indent = (text, by) => text.replaceAll('\n', '\n' + ' '.repeat(by));
/** JSON is nearly Python: only the words for yes, no and nothing differ. */
const python = value => JSON.stringify(value, null, 4).replace(/^(\s*(?:"[^"]*": )?)(true|false|null)(?=,?$)/gm, (_, before, word) => before + { true: 'True', false: 'False', null: 'None' }[word]).replace(/([^,{[\n])\n(\s*[}\]])/g, '$1,\n$2');
/** A key that is written out, such as the test key, or the one kept in the environment. */
const written = key => typeof key === 'string' ? key : '';
const inOneLine = value => '{' + Object.entries(value).map(([name, item]) => `"${name}": ${{ true: 'True', false: 'False' }[item] || JSON.stringify(item)}`).join(', ') + '}';
/** JavaScript people write: no quotes around names, single quotes around text, a comma after the last line. */
const script = value => lines(value).replace(/^(\s*)"(\w+)":/gm, '$1$2:').replace(/"((?:[^"\\]|\\.)*)"/g, (_, text) => `'${text.replaceAll('\\"', '"').replaceAll("'", "\\'")}'`).replace(/([^,{[\n])\n(\s*[}\]])/g, '$1,\n$2');

const write = {
  curl({ method, body, key, ...request }) {
    const parts = [
      ...(method === 'GET' ? [] : ['-X ' + method]), ...(key ? [`-H "Authorization: Bearer ${written(key) || '$DIGIVATED_KEY'}"`] : []),
      ...(method === 'GET' ? [] : ['-H "Idempotency-Key: $(uuidgen)"', '-H "Content-Type: application/json"', '-d ' + inShell(lines(body || {}))]),
    ];
    return [`curl "${requestUrl(request)}"`, ...parts].join(' \\\n  ');
  },
  js({ method, body, key, ...request }) {
    const headers = [
      ...(key ? [written(key) ? `Authorization: 'Bearer ${key}',` : 'Authorization: `Bearer ${process.env.DIGIVATED_KEY}`,'] : []),
      ...(method === 'GET' ? [] : ["'Content-Type': 'application/json',", "'Idempotency-Key': crypto.randomUUID(),"]),
    ];
    const options = [
      ...(method === 'GET' ? [] : [`method: '${method}',`]), ...(headers.length ? [`headers: {\n    ${headers.join('\n    ')}\n  },`] : []),
      ...(method === 'GET' ? [] : [`body: JSON.stringify(${indent(script(body || {}), 2)}),`]),
    ];
    return `const response = await fetch('${requestUrl(request)}'${options.length ? `, {\n  ${options.join('\n  ')}\n}` : ''});\nconsole.log(await response.json());`;
  },
  python({ method, path, query, body, key, sandbox }) {
    const headers = [
      ...(key ? [written(key) ? `"Authorization": "Bearer ${key}",` : '"Authorization": f"Bearer {os.environ[\'DIGIVATED_KEY\']}",'] : []), ...(method === 'GET' ? [] : ['"Idempotency-Key": str(uuid.uuid4()),']),
    ];
    const given = [
      `"${requestUrl({ path, sandbox })}",`, ...(query && Object.keys(query).length ? [`params=${inOneLine(query)},`] : []),
      ...(headers.length ? [`headers={\n        ${headers.join('\n        ')}\n    },`] : []), ...(method === 'GET' ? [] : [`json=${indent(python(body || {}), 4)},`]),
    ];
    const needs = [...(key && !written(key) ? ['import os'] : []), ...(method === 'GET' ? [] : ['import uuid']), 'import requests'];
    return `${needs.join('\n')}\n\nresponse = requests.${method.toLowerCase()}(\n    ${given.join('\n    ')}\n)\nprint(response.json())`;
  },
};
export const codeFor = (language, request) => write[language](request);

const safe = text => text.replace(/[&<>]/g, sign => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[sign]);
/** Code as HTML, with one quiet colour for everything in quotes except the names of fields. */
export const tint = text => safe(text).replace(/"(?:[^"\\\n]|\\.)*"(:?)|'(?:[^'\\\n]|\\.)*'|`[^`\n]*`/g, (found, name) => name ? found : `<i>${found}</i>`);
