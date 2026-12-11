CREATE TYPE "finance_transaction_type" AS ENUM ('income', 'expense');

CREATE TABLE "finance_transactions" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "type" "finance_transaction_type" NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "category" VARCHAR(50) NOT NULL,
    "transaction_date" DATE NOT NULL,
    "description" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "finance_transactions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "finance_transactions_amount_cents_positive_check" CHECK ("amount_cents" > 0),
    CONSTRAINT "finance_transactions_category_nonblank_check" CHECK (char_length(trim("category")) > 0)
);

CREATE INDEX "finance_transactions_workspace_id_transaction_date_created_at_id_idx"
ON "finance_transactions"("workspace_id", "transaction_date", "created_at", "id");

ALTER TABLE "finance_transactions"
ADD CONSTRAINT "finance_transactions_workspace_id_fkey"
FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
