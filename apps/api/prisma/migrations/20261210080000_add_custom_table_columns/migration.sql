CREATE TYPE "table_column_type" AS ENUM ('TEXT', 'NUMBER', 'DATE', 'BOOLEAN');

CREATE TABLE "table_columns" (
    "id" UUID NOT NULL,
    "table_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "table_column_type" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "table_columns_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "table_columns_table_id_created_at_idx"
ON "table_columns"("table_id", "created_at");

ALTER TABLE "table_columns"
ADD CONSTRAINT "table_columns_table_id_fkey"
FOREIGN KEY ("table_id") REFERENCES "custom_tables"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
