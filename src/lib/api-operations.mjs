// The public API as the reference shows it: grouped, with every field in words and one example to copy.
import { exampleFor, openapi } from '../../server/mcp/openapi.mjs';
import { GROUPS, toolByName } from '../../server/mcp/tools.mjs';
import answers from '../data/api-examples.json' with { type: 'json' };
import { fieldWords } from './field-words.mjs';

/** The example request to one operation, for src/lib/api-code.mjs. */
export function requestFor(name) {
  const tool = toolByName.get(name), args = { ...exampleFor(name) }, [method, route] = tool.rest;
  const path = route.replace(/\{(\w+)\}/g, (_, field) => { const value = args[field]; delete args[field]; return encodeURIComponent(value); });
  return { method, path, ...(method === 'GET' ? { query: args } : { body: args }), key: Boolean(tool.scope) };
}

function operation(name) {
  const tool = toolByName.get(name), [method, path] = tool.rest, described = openapi().paths[path][method.toLowerCase()], body = described.requestBody?.content['application/json'].schema;
  const fields = [
    ...(described.parameters || []).filter(item => item.name).map(item => ({ name: item.name, needed: item.required, about: item.description, kind: fieldWords(item.schema) })),
    ...Object.entries(body?.properties || {}).map(([field, schema]) => ({ name: field, needed: Boolean(body.required?.includes(field)), about: schema.description, kind: fieldWords(schema) })),
  ];
  return { name, title: tool.title, about: tool.description, scope: tool.scope || '', method, path, fields: [...fields.filter(field => field.needed), ...fields.filter(field => !field.needed)], request: requestFor(name), answer: answers[name] };
}
export const operationGroups = () => GROUPS.map(group => ({ ...group, operations: group.tools.map(operation) }));
