// lib/prisma.ts
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

// In dev, the client survives hot reloads on globalThis. It is rebuilt when
// `prisma generate` produced a new PrismaClient class (schema change).
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
  prismaClientClass: typeof PrismaClient | undefined;
};

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

function createPrismaClient() {
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString }),
    log: ["error", "warn"],
  });
}

const shouldReuseGlobalPrisma =
  typeof globalForPrisma.prisma !== "undefined" &&
  globalForPrisma.prismaClientClass === PrismaClient;

export const prisma: PrismaClient = shouldReuseGlobalPrisma
  ? globalForPrisma.prisma!
  : createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.prismaClientClass = PrismaClient;
}
