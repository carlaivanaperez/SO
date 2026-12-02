/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  roots: ["<rootDir>/src"],
  testMatch: ["**/*.spec.ts"],
  transform: { "^.+\\.ts$": ["ts-jest", {}] },
  moduleNameMapper: {
    // @asado/db solo reexporta @prisma/client: lo apuntamos directo y evitamos
    // instanciar el PrismaClient singleton en los tests.
    "^@asado/db$": "@prisma/client",
  },
};
