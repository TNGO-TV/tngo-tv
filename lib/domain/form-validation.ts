/** Share the field/error relationship across native inputs, selects and textareas. */
export function fieldValidation(id: string, error?: string | null, descriptionId?: string) {
  const errorId = `${id}-error`;
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby":
      [descriptionId, error ? errorId : undefined].filter(Boolean).join(" ") || undefined,
  } as const;
}
