export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

// Prisma Int columns map to signed PostgreSQL integers.
export function isPositiveInt32(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647
}

export function parseRouteId(raw: string) {
  if (!/^\d+$/.test(raw)) return null
  const id = Number(raw)
  return isPositiveInt32(id) ? id : null
}
