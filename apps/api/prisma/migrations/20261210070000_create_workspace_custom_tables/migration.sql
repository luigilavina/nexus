CREATE TABLE "custom_tables" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "custom_tables_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "custom_tables_workspace_id_created_at_idx"
ON "custom_tables"("workspace_id", "created_at");

ALTER TABLE "custom_tables"
ADD CONSTRAINT "custom_tables_workspace_id_fkey"
FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
