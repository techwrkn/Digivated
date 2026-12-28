// What fits in a field of the API, as a sentence. The reference shows it, and the answer to a wrong value repeats it.
const amount = value => value.toLocaleString('en-US');

export function fieldWords(schema) {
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
