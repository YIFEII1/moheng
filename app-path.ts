export function normalizeBasePath(value?: string): string {
  const segments = (value ?? "/").split("/").filter(Boolean);
  return segments.length ? `/${segments.join("/")}/` : "/";
}
