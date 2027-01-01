// A shared scene holds only this small reference. Slot contents stay on the
// individual player's machine and are never resolved by the scene validator.
export const gameSlots = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;
export type GameSlot = (typeof gameSlots)[number];
export function gameSlot(data: unknown): GameSlot | undefined {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return;
  if (Object.keys(data).length !== 1 || !Object.hasOwn(data, 'slot')) return;
  const slot = (data as { slot: unknown }).slot;
  return gameSlots.find((name) => name === slot);
}
