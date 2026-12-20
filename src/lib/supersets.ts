/**
 * The one superset rule, used on the loaded clip, on the page after every Remove, and on the server over what is sent:
 * a label is kept only when every item carrying it sits in one consecutive run of two or more. Otherwise every item
 * with that label gets null, so a superset with a gap, or of one, never reaches Hevy.
 */
export function keepConsecutiveGroups<L>(labels: readonly (L | null | undefined)[]): (L | null)[] {
  const at = new Map<L, number[]>();
  labels.forEach((l, i) => {
    if (l !== null && l !== undefined) at.set(l, [...(at.get(l) ?? []), i]);
  });
  const kept = new Set<L>();
  for (const [l, ix] of at) if (ix.length >= 2 && ix[ix.length - 1] - ix[0] + 1 === ix.length) kept.add(l);
  return labels.map((l) => (l !== null && l !== undefined && kept.has(l) ? l : null));
}
