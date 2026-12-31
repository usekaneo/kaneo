const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
  ["nbsp", " "],
]);

export function decodeEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/giu,
    (whole, name: string) => {
      const code = /^#x/iu.test(name)
        ? Number.parseInt(name.slice(2), 16)
        : name.startsWith("#")
          ? Number(name.slice(1))
          : Number.NaN;
      if (Number.isInteger(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return ENTITIES.get(name.toLowerCase()) ?? whole;
    },
  );
}

const ATTRIBUTE = /\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+))/gu;

export function attribute(tag: string, name: string): string {
  for (const [, key, quoted, single, bare] of tag.matchAll(ATTRIBUTE)) {
    if (key?.toLowerCase() === name) {
      return decodeEntities(quoted ?? single ?? bare ?? "").trim();
    }
  }
  return "";
}
