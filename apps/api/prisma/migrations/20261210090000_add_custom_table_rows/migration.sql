CREATE TABLE "table_rows" (
    "id" UUID NOT NULL,
    "table_id" UUID NOT NULL,
    "values" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "table_rows_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "table_rows_table_id_created_at_idx"
ON "table_rows"("table_id", "created_at");

ALTER TABLE "table_rows"
ADD CONSTRAINT "table_rows_table_id_fkey"
FOREIGN KEY ("table_id") REFERENCES "custom_tables"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
