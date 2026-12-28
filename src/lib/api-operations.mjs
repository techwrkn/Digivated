// The public API as the reference shows it: grouped, with every field in words and one example to copy.
import { exampleFor, openapi } from '../../server/mcp/openapi.mjs';
import { GROUPS, toolByName } from '../../server/mcp/tools.mjs';
import answers from '../data/api-examples.json' with { type: 'json' };

const amount = value => value.toLocaleString('en-US');
/** What fits in a field, as a sentence. */
function kind(schema) {
  const type = Array.isArray(schema.type) ? schema.type.find(one => one !== 'null') : schema.type, normally = schema.default === undefined || schema.default === '' ? '' : ` Normally \`${schema.default}\`.`;
  if (schema.enum) return `One of ${schema.enum.map(one => '`' + one + '`').join(', ')}.${normally}`;
  if (type === 'boolean') return '`true` or `false`.' + normally;
  if (type === 'integer' || type === 'number') {
    const from = schema.minimum, to = schema.maximum < 1e9 ? schema.maximum : undefined;
    return (type === 'integer' ? 'Whole number' : 'Number') + (from !== undefined && to !== undefined ? ` from ${amount(from)} to ${amount(to)}` : from !== undefined ? `, ${amount(from)} or more` : '') + '.' + normally;
  }
  if (type === 'array') return `A list of up to ${schema.maxItems}.`;
  if (schema.format === 'date') return 'A date.';
  return ((schema.maxLength ? `Text of up to ${amount(schema.maxLength)} characters.` : '') + normally).trim();
}

/** The example request to one operation, for src/lib/api-code.mjs. */
export function requestFor(name) {
  const tool = toolByName.get(name), args = { ...exampleFor(name) }, [method, route] = tool.rest;
  const path = route.replace(/\{(\w+)\}/g, (_, field) => { const value = args[field]; delete args[field]; return encodeURIComponent(value); });
  return { method, path, ...(method === 'GET' ? { query: args } : { body: args }), key: Boolean(tool.scope) };
}

function operation(name) {
  const tool = toolByName.get(name), [method, path] = tool.rest, described = openapi().paths[path][method.toLowerCase()], body = described.requestBody?.content['application/json'].schema;
  const fields = [
    ...(described.parameters || []).filter(item => item.name).map(item => ({ name: item.name, needed: item.required, about: item.description, kind: kind(item.schema) })),
    ...Object.entries(body?.properties || {}).map(([field, schema]) => ({ name: field, needed: Boolean(body.required?.includes(field)), about: schema.description, kind: kind(schema) })),
  ];
  return { name, title: tool.title, about: tool.description, scope: tool.scope || '', method, path, fields: [...fields.filter(field => field.needed), ...fields.filter(field => !field.needed)], request: requestFor(name), answer: answers[name] };
}
export const operationGroups = () => GROUPS.map(group => ({ ...group, operations: group.tools.map(operation) }));
