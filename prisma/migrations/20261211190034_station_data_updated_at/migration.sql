-- AlterTable
ALTER TABLE "feed_sync_state" DROP COLUMN "data_updated_at";

-- AlterTable: nullable first so existing rows can be backfilled
ALTER TABLE "station" ADD COLUMN "data_updated_at" TIMESTAMP(3);
UPDATE "station" SET "data_updated_at" = now();
ALTER TABLE "station" ALTER COLUMN "data_updated_at" SET NOT NULL;
