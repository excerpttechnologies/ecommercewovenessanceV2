export function visibleProductName(name?: string | null): string | undefined {
  const trimmed = name?.trim();
  if (!trimmed || trimmed.toUpperCase() === "4-SRT") return undefined;
  return name ?? undefined;
}
