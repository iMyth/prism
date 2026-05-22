/**
 * Minimal YAML parser for skill definition files.
 * Handles: strings, numbers, booleans, arrays (- item), objects (key: value), nested lists.
 * Does NOT handle: multi-line strings, anchors/aliases, complex flow syntax.
 */

function parseValue(raw) {
  const s = raw.trim();
  if (s === '' || s === '~' || s === 'null') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;

  // Quoted string
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }

  // Number
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);

  // Inline JSON object
  if (s.startsWith('{') && s.endsWith('}')) {
    try { return JSON.parse(s); } catch { return s; }
  }

  // Inline array
  if (s.startsWith('[') && s.endsWith(']')) {
    try { return JSON.parse(s); } catch { return s; }
  }

  return s;
}

export function parseYaml(text) {
  const lines = text.split('\n');
  const root = {};
  const stack = [{ obj: root, indent: -1 }];
  let currentArrayKey = null;
  let currentArrayParent = null;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];

    // Skip empty lines and comments
    if (!line.trim() || line.trim().startsWith('#')) continue;

    // Remove trailing comments (not inside quotes)
    if (!line.includes('"')) {
      const ci = line.indexOf(' #');
      if (ci > 0) line = line.slice(0, ci);
    }

    const indent = line.search(/\S/);
    const trimmed = line.trim();

    // Array item: "- value" or "- key: value"
    if (trimmed.startsWith('- ')) {
      const itemContent = trimmed.slice(2).trim();

      // Find the parent array context (one level above current indent)
      let ctx = stack[stack.length - 1];
      while (stack.length > 1 && ctx.indent >= indent) {
        stack.pop();
        ctx = stack[stack.length - 1];
      }

      if (ctx.arrayKey) {
        if (itemContent.includes(': ')) {
          // Array of objects: "- name: foo"
          const obj = {};
          const [key, ...rest] = itemContent.split(': ');
          obj[key.trim()] = parseValue(rest.join(': '));
          ctx.obj[ctx.arrayKey].push(obj);
          // Push nested object context
          stack.push({ obj: obj, indent: indent + 2, arrayKey: null });
        } else {
          ctx.obj[ctx.arrayKey].push(parseValue(itemContent));
        }
      }
      continue;
    }

    // Key-value or key-object
    const colonIdx = trimmed.indexOf(':');
    if (colonIdx === -1) continue;

    const key = trimmed.slice(0, colonIdx).trim();
    const rawValue = trimmed.slice(colonIdx + 1).trim();

    // Pop stack to find correct parent
    let ctx = stack[stack.length - 1];
    while (stack.length > 1 && ctx.indent >= indent) {
      stack.pop();
      ctx = stack[stack.length - 1];
    }

    const parent = ctx.obj;

    if (rawValue === '' || rawValue === '|' || rawValue === '>') {
      // Could be an array or nested object - peek ahead
      const nextLine = lines.slice(i + 1).find((l) => l.trim() && !l.trim().startsWith('#'));
      if (nextLine && nextLine.trim().startsWith('- ')) {
        parent[key] = [];
        stack.push({ obj: parent, indent, arrayKey: key });
      } else {
        // Nested object
        const nested = {};
        parent[key] = nested;
        stack.push({ obj: nested, indent, arrayKey: null });
      }
    } else {
      parent[key] = parseValue(rawValue);
      // Check if this is an inline array like [a, b, c]
      if (Array.isArray(parent[key])) {
        // Keep as array, don't push context
      }
    }
  }

  return root;
}

export default { parseYaml };
