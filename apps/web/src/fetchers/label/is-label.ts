export function isLabel(label: { id: string; name: string; color: string }) {
  return (
    typeof label.id === "string" &&
    typeof label.name === "string" &&
    typeof label.color === "string"
  );
}
