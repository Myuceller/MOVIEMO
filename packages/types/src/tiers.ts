export const personalTiers = ["S", "A", "B", "C", "D", "E", "F"] as const;
export type Tier = (typeof personalTiers)[number];
