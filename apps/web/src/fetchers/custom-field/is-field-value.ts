export function isFieldValue(row: {
  taskId: string;
  fieldId: string;
  fieldName: string;
  fieldType: string;
  value: string | null;
}) {
  return (
    typeof row.taskId === "string" &&
    typeof row.fieldId === "string" &&
    typeof row.fieldType === "string" &&
    typeof row.fieldName === "string" &&
    (row.value === null || typeof row.value === "string")
  );
}
