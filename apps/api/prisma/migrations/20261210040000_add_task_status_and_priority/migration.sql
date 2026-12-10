-- CreateEnum
CREATE TYPE "task_status" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- CreateEnum
CREATE TYPE "task_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- AlterTable
ALTER TABLE "tasks"
ADD COLUMN "status" "task_status" NOT NULL DEFAULT 'TODO',
ADD COLUMN "priority" "task_priority" NOT NULL DEFAULT 'MEDIUM';
