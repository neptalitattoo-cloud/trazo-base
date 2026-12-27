export const packs = [
  [8, 2.99],
  [25, 6.99],
  [60, 13.99],
  [150, 27.99],
] as const;
export interface BillingAdapter {
  purchase(pack: (typeof packs)[number]): Promise<number>;
}
export const simulated: BillingAdapter = {
  async purchase([amount]) {
    return amount;
  },
};
export async function charge<T>(
  balance: number,
  change: (delta: number) => void,
  operation: () => Promise<T>,
) {
  if (balance < 1) throw Error("Saldo insuficiente");
  change(-1);
  try {
    return await operation();
  } catch (error) {
    change(1);
    throw error;
  }
}
export function estimate(usd: number, rate: number, coin: number) {
  const eur = usd * rate,
    net = coin * 0.85;
  const suggested = usd === 0 ? 0 : Math.floor(eur / net) + 1;
  return { eur, suggested, margin: suggested * net - eur };
}
