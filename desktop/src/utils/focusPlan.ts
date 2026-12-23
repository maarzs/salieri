export type FocusPlan = { work: number; rest: number; rounds: number };

export const presets = {
  classic: { work: 25, rest: 5, rounds: 4 },
  sprint: { work: 15, rest: 3, rounds: 2 },
  deep: { work: 50, rest: 10, rounds: 2 },
} as const satisfies Record<string, FocusPlan>;

const isInRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;

export function validatePlan(raw: unknown): FocusPlan | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { work, rest, rounds } = raw as Record<string, unknown>;
  if (!isInRange(work, 1, 180) || !isInRange(rest, 1, 60) || !isInRange(rounds, 1, 8)) return null;
  return { work, rest, rounds };
}

export function planMinutes(plan: FocusPlan): number {
  return plan.rounds * (plan.work + plan.rest);
}

export function describePlan(plan: FocusPlan): string {
  return `${plan.work}+${plan.rest} min × ${plan.rounds} rounds (${planMinutes(plan)} min)`;
}
