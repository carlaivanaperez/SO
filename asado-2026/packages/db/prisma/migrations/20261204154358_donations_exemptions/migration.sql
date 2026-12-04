-- AlterEnum
ALTER TYPE "PaymentType" ADD VALUE 'DONATION';

-- AlterTable
ALTER TABLE "attendances" ADD COLUMN     "exempt_reason" TEXT;
