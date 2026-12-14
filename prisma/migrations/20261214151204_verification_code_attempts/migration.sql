-- AlterTable
ALTER TABLE "email_verification_code" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0;
