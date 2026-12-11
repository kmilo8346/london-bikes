-- CreateTable
CREATE TABLE "feed_sync_state" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "locked_until" TIMESTAMP(3),
    "next_sync_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "data_updated_at" TIMESTAMP(3),

    CONSTRAINT "feed_sync_state_pkey" PRIMARY KEY ("id")
);

-- Seed the single coordination row
INSERT INTO "feed_sync_state" ("id") VALUES (1);
