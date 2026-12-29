/** GitHub only accepts a new App's settings as a form POST from the browser. */
export function submitManifest({
  url,
  manifest,
}: {
  url: string;
  manifest: string;
}) {
  const form = document.createElement("form");
  form.method = "post";
  form.action = url;
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "manifest";
  input.value = manifest;
  form.append(input);
  document.body.append(form);
  form.submit();
}
