-- CreateTable
CREATE TABLE "station" (
    "id" INTEGER NOT NULL,
    "terminal_name" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "long" DOUBLE PRECISION NOT NULL,
    "nb_docks" INTEGER NOT NULL,
    "installed" BOOLEAN NOT NULL,
    "temporary" BOOLEAN NOT NULL,
    "locked" BOOLEAN NOT NULL,
    "nb_bikes" INTEGER NOT NULL,
    "nb_standard_bikes" INTEGER NOT NULL,
    "nb_e_bikes" INTEGER NOT NULL,
    "nb_empty_docks" INTEGER NOT NULL,

    CONSTRAINT "station_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "station_snapshot" (
    "station_id" INTEGER NOT NULL,
    "captured_at" TIMESTAMP(3) NOT NULL,
    "nb_bikes" INTEGER NOT NULL,
    "nb_empty_docks" INTEGER NOT NULL,
    "locked" BOOLEAN NOT NULL,

    CONSTRAINT "station_snapshot_pkey" PRIMARY KEY ("station_id","captured_at")
);

-- AddForeignKey
ALTER TABLE "station_snapshot" ADD CONSTRAINT "station_snapshot_station_id_fkey" FOREIGN KEY ("station_id") REFERENCES "station"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
