import { argon2, randomBytes } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";

const ARGON2_PARAMETERS = {
  parallelism: 1,
  tagLength: 32,
  memory: 19_456,
  passes: 2,
};

interface RegistrationInput {
  email: string;
  password: string;
}

@Injectable()
export class AuthService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async register(input: unknown) {
    const { email, password } = this.validateInput(input);
    const passwordHash = await this.hashPassword(password);

    try {
      const user = await this.prisma.client.user.create({
        data: { email, passwordHash },
      });

      return { id: user.id, email: user.email, createdAt: user.createdAt };
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          "An account with this email already exists.",
        );
      }

      throw error;
    }
  }

  private validateInput(input: unknown): RegistrationInput {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid registration data.");
    }

    const fields = input as Record<string, unknown>;
    const email = fields.email;
    const password = fields.password;
    const allowedFields = new Set(["email", "password"]);

    if (
      Object.keys(fields).some((field) => !allowedFields.has(field)) ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      throw new BadRequestException("Invalid registration data.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const validEmail =
      normalizedEmail.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
    const passwordLength = Array.from(password).length;
    const passwordBytes = Buffer.byteLength(password, "utf8");

    if (!validEmail || passwordLength < 12 || passwordBytes > 128) {
      throw new BadRequestException("Invalid registration data.");
    }

    return { email: normalizedEmail, password };
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derivedKey = await new Promise<Buffer>((resolve, reject) => {
      argon2(
        "argon2id",
        {
          ...ARGON2_PARAMETERS,
          message: Buffer.from(password, "utf8"),
          nonce: salt,
        },
        (error, key) => (error ? reject(error) : resolve(key)),
      );
    });

    const encode = (value: Buffer) =>
      value.toString("base64").replace(/=+$/, "");
    return `$argon2id$v=19$m=${ARGON2_PARAMETERS.memory},t=${ARGON2_PARAMETERS.passes},p=${ARGON2_PARAMETERS.parallelism}$${encode(salt)}$${encode(derivedKey)}`;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    );
  }
}
