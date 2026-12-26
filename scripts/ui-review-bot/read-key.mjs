export function readKey(text) {
  const match = text.match(
    /^[ \t]*(?:export[ \t]+)?(?:API_KEY|OPENROUTER_API_KEY)[ \t]*=(.*)$/m,
  );
  if (!match)
    throw new Error(
      "The env file must contain API_KEY=… or OPENROUTER_API_KEY=….",
    );
  let value = match[1].trim();
  if (value.startsWith('"') || value.startsWith("'")) {
    const end = value.indexOf(value[0], 1);
    if (end === -1) throw new Error("The API key has an unclosed quote.");
    value = value.slice(1, end);
  } else value = value.replace(/(?:^|\s+)#.*$/, "").trim();
  if (value.length < 15) throw new Error("The API key is missing or empty.");
  return value;
}
