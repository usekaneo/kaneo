export const DEFAULT_MODEL = "qwen/qwen3.8-flash";

export async function getModelReasoning(model) {
  const response = await fetch("https://openrouter.ai/api/v1/models", {
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok)
    throw new Error("Could not load the OpenRouter model catalog.");
  const { data } = await response.json();
  const selected = data.find(
    (m) =>
      m.id === model &&
      !m.id.includes(":batch") &&
      m.architecture?.input_modalities?.includes("image") &&
      m.architecture?.output_modalities?.includes("text"),
  );
  if (!selected)
    throw new Error("Model is unavailable or does not support image input.");
  const { reasoning } = selected;
  if (reasoning?.supports_max_tokens) return { max_tokens: 512, exclude: true };
  if (reasoning?.supported_efforts?.includes("low"))
    return { effort: "low", exclude: true };
  if (reasoning && !reasoning.mandatory) return { enabled: false };
}
