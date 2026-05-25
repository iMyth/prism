/**
 * Convert an admin-facing parameters[] array into an MCP inputSchema.
 *
 * Each parameter has: { name, in, required, description, schema }
 * The output is a JSON Schema object for the MCP tool definition.
 */
export function buildInputSchema(parameters = []) {
  const properties = {};
  const required = [];

  for (const p of parameters) {
    const prop = { ...(p.schema || {}) };
    if (p.description) prop.description = p.description;
    properties[p.name] = prop;
    if (p.required) required.push(p.name);
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}
