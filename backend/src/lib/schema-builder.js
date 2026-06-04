/**
 * Convert an admin-facing parameters[] array OR raw JSON Schema into an MCP inputSchema.
 *
 * Supports two modes:
 *   1. parameters[] mode: legacy array format { name, in, required, description, schema }
 *   2. schema mode: direct JSON Schema object (passed through as-is with validation)
 *
 * The output is always a JSON Schema object for the MCP tool definition.
 */
export function buildInputSchema(parametersOrSchema = []) {
  // Schema mode: if it's a plain object with "type" at top level, treat as raw JSON Schema
  if (parametersOrSchema && !Array.isArray(parametersOrSchema) && typeof parametersOrSchema === 'object') {
    const schema = parametersOrSchema;
    // Ensure it's a valid object schema
    if (schema.type !== 'object') {
      return { type: 'object', properties: { body: schema } };
    }
    return schema;
  }

  // Parameters mode: convert array to JSON Schema
  const parameters = parametersOrSchema || [];
  const properties = {};
  const required = [];

  for (const p of parameters) {
    const prop = { ...(p.schema || {}) };
    if (p.description) prop.description = p.description;
    if (!prop.type) prop.type = 'string';
    properties[p.name] = prop;
    if (p.required) required.push(p.name);
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
  };
}
