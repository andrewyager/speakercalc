/** Reads cases from hand-calculations.json for tests. A null expected value throws, so the test fails. */
import data from './hand-calculations.json'

export const tolerance = data.tolerance

type Case = (typeof data.cases)[number]

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function handCase(id: string): { inputs: Record<string, any>; expected: Record<string, number> } {
  const c = data.cases.find((x: Case) => x.id === id)
  if (!c) throw new Error(`No case "${id}" in hand-calculations.json`)
  for (const [key, value] of Object.entries(c.expected)) {
    if (value === null) throw new Error(`Case "${id}" has no expected ${key} yet. Fill it in from your paper working.`)
  }
  return c as never
}

/** Passes when |actual − expected| ≤ tol. Returns a readable message for failures. */
export function within(actual: number, expected: number, tol: number): boolean {
  return Math.abs(actual - expected) <= tol + 1e-9
}
