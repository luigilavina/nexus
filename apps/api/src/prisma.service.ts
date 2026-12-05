import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { loadEnvFile } from "node:process";
import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client";

@Injectable()
export class PrismaService implements OnModuleDestroy {
  private instance?: PrismaClient;

  get client(): PrismaClient {
    if (this.instance) {
      return this.instance;
    }

    const envFile = resolve(__dirname, "../../../.env");
    if (!process.env.DATABASE_URL && existsSync(envFile)) {
      loadEnvFile(envFile);
    }

    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is required for database access.");
    }

    this.instance = new PrismaClient({
      adapter: new PrismaPg({ connectionString }),
    });

    return this.instance;
  }

  async onModuleDestroy(): Promise<void> {
    await this.instance?.$disconnect();
  }
}
