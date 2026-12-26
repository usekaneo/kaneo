type Frontmatter = Record<string, string | boolean>;

const DELIMITER = "---";

function parseValue(raw: string) {
  const value = raw.trim();

  if (value === "true") return true;
  if (value === "false") return false;

  const quote = value[0];
  if ((quote === '"' || quote === "'") && value.endsWith(quote)) {
    return value.slice(1, -1).replace(new RegExp(`\\\\${quote}`, "g"), quote);
  }

  return value;
}

// Posts use a flat set of metadata fields.
export function parseFrontmatter(source: string, file: string) {
  const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
  if (lines[0] !== DELIMITER) {
    throw new Error(
      `Blog post ${file} does not start with a "---" frontmatter block.`,
    );
  }
  const end = lines.indexOf(DELIMITER, 1);
  if (end === -1) {
    throw new Error(`Blog post ${file} has an unterminated frontmatter block.`);
  }

  const data: Frontmatter = Object.create(null);
  for (const line of lines.slice(1, end)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf(":");
    if (separator === -1) {
      throw new Error(
        `Blog post ${file} has a frontmatter line without a "key: value" pair: ${trimmed}`,
      );
    }

    const key = trimmed.slice(0, separator).trim();
    if (key === "") {
      throw new Error(
        `Blog post ${file} has a frontmatter entry with an empty key.`,
      );
    }

    data[key] = parseValue(trimmed.slice(separator + 1));
  }

  return { data, content: lines.slice(end + 1).join("\n") };
}
