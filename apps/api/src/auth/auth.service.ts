import { createHash, randomBytes, timingSafeEqual, argon2 } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  NotFoundException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { PrismaService } from "../prisma.service";
import {
  detectProfilePhotoMediaType,
  isSupportedProfilePhotoMediaType,
  MAX_PROFILE_PHOTO_BYTES,
  type UploadedProfilePhoto,
} from "./profile-photo";
import { SESSION_TTL_MS } from "./session-security";

const ARGON2_PARAMETERS = {
  parallelism: 1,
  tagLength: 32,
  memory: 19_456,
  passes: 2,
};

const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

interface Credentials {
  email: string;
  password: string;
}

@Injectable()
export class AuthService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async register(input: unknown) {
    const credentials = this.parseCredentials(input);
    if (!credentials) {
      throw new BadRequestException("Invalid registration data.");
    }

    const passwordHash = await this.hashPassword(credentials.password);

    try {
      const user = await this.prisma.client.user.create({
        data: { email: credentials.email, passwordHash },
      });

      return this.toPublicUser(user);
    } catch (error) {
      if (this.isUniqueConstraintError(error)) {
        throw new ConflictException(
          "An account with this email already exists.",
        );
      }

      throw error;
    }
  }

  async login(input: unknown) {
    const credentials = this.parseCredentials(input);
    if (!credentials) {
      const password = this.getCandidatePassword(input);
      await this.derivePassword(password, randomBytes(16));
      throw new UnauthorizedException("Invalid email or password.");
    }

    const user = await this.prisma.client.user.findUnique({
      where: { email: credentials.email },
    });

    if (!user) {
      await this.derivePassword(credentials.password, randomBytes(16));
      throw new UnauthorizedException("Invalid email or password.");
    }

    if (!(await this.verifyPassword(credentials.password, user.passwordHash))) {
      throw new UnauthorizedException("Invalid email or password.");
    }

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    const tokenHash = this.hashSessionToken(token);

    await this.prisma.client.session.create({
      data: { userId: user.id, tokenHash, expiresAt },
    });

    return {
      token,
      expiresAt,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
      },
    };
  }

  async getSession(token: string | undefined) {
    if (!token || !SESSION_TOKEN_PATTERN.test(token)) {
      throw new UnauthorizedException("A valid session is required.");
    }

    const session = await this.prisma.client.session.findUnique({
      where: { tokenHash: this.hashSessionToken(token) },
      include: { user: true },
    });

    if (!session) {
      throw new UnauthorizedException("A valid session is required.");
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      await this.prisma.client.session.delete({ where: { id: session.id } });
      throw new UnauthorizedException("A valid session is required.");
    }

    return {
      id: session.user.id,
      email: session.user.email,
      displayName: session.user.displayName,
    };
  }

  async updateProfile(userId: string, input: unknown) {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      throw new BadRequestException("Invalid profile data.");
    }

    const fields = input as Record<string, unknown>;
    if (
      Object.keys(fields).some((field) => field !== "displayName") ||
      !("displayName" in fields)
    ) {
      throw new BadRequestException("Invalid profile data.");
    }

    const value = fields.displayName;
    if (value !== null && typeof value !== "string") {
      throw new BadRequestException("Invalid display name.");
    }

    const displayName = value === null ? null : value.trim();
    if (
      displayName !== null &&
      (Array.from(displayName).length < 1 ||
        Array.from(displayName).length > 80 ||
        this.containsControlCharacters(displayName))
    ) {
      throw new BadRequestException("Invalid display name.");
    }

    const user = await this.prisma.client.user.update({
      where: { id: userId },
      data: { displayName },
      select: { id: true, email: true, displayName: true },
    });

    return user;
  }

  async replaceProfilePhoto(
    userId: string,
    file: UploadedProfilePhoto | undefined,
  ): Promise<void> {
    if (
      !file ||
      !Buffer.isBuffer(file.buffer) ||
      file.buffer.length === 0 ||
      file.buffer.length > MAX_PROFILE_PHOTO_BYTES ||
      !isSupportedProfilePhotoMediaType(file.mimetype) ||
      detectProfilePhotoMediaType(file.buffer) !== file.mimetype
    ) {
      throw new BadRequestException("Invalid profile photo.");
    }

    const imageData = Uint8Array.from(file.buffer);

    await this.prisma.client.profilePhoto.upsert({
      where: { userId },
      create: {
        userId,
        imageData,
        mediaType: file.mimetype,
      },
      update: {
        imageData,
        mediaType: file.mimetype,
      },
    });
  }

  async getProfilePhoto(
    userId: string,
  ): Promise<{ imageData: Buffer; mediaType: string }> {
    const photo = await this.prisma.client.profilePhoto.findUnique({
      where: { userId },
      select: { imageData: true, mediaType: true },
    });

    if (
      !photo ||
      !isSupportedProfilePhotoMediaType(photo.mediaType) ||
      detectProfilePhotoMediaType(photo.imageData) !== photo.mediaType
    ) {
      throw new NotFoundException("Profile photo not found.");
    }

    return {
      imageData: Buffer.from(photo.imageData),
      mediaType: photo.mediaType,
    };
  }

  async deleteProfilePhoto(userId: string): Promise<void> {
    await this.prisma.client.profilePhoto.deleteMany({ where: { userId } });
  }

  async logout(token: string | undefined): Promise<void> {
    if (token && SESSION_TOKEN_PATTERN.test(token)) {
      await this.prisma.client.session.deleteMany({
        where: { tokenHash: this.hashSessionToken(token) },
      });
    }
  }

  private parseCredentials(input: unknown): Credentials | undefined {
    if (typeof input !== "object" || input === null || Array.isArray(input)) {
      return undefined;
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
      return undefined;
    }

    const normalizedEmail = email.trim().toLowerCase();
    const validEmail =
      normalizedEmail.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
    const passwordLength = Array.from(password).length;
    const passwordBytes = Buffer.byteLength(password, "utf8");

    if (!validEmail || passwordLength < 12 || passwordBytes > 128) {
      return undefined;
    }

    return { email: normalizedEmail, password };
  }

  private getCandidatePassword(input: unknown): string {
    if (
      typeof input === "object" &&
      input !== null &&
      "password" in input &&
      typeof input.password === "string" &&
      Buffer.byteLength(input.password, "utf8") <= 128
    ) {
      return input.password;
    }

    return "invalid-credentials";
  }

  private async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(16);
    const derivedKey = await this.derivePassword(password, salt);
    const encode = (value: Buffer) =>
      value.toString("base64").replace(/=+$/, "");

    return `$argon2id$v=19$m=${ARGON2_PARAMETERS.memory},t=${ARGON2_PARAMETERS.passes},p=${ARGON2_PARAMETERS.parallelism}$${encode(salt)}$${encode(derivedKey)}`;
  }

  private async verifyPassword(
    password: string,
    storedHash: string,
  ): Promise<boolean> {
    const [, algorithm, version, parameters, saltValue, hashValue] =
      storedHash.split("$");

    if (
      algorithm !== "argon2id" ||
      version !== "v=19" ||
      parameters !== "m=19456,t=2,p=1" ||
      !/^[A-Za-z0-9+/]+$/.test(saltValue ?? "") ||
      !/^[A-Za-z0-9+/]+$/.test(hashValue ?? "")
    ) {
      await this.derivePassword(password, randomBytes(16));
      return false;
    }

    const salt = Buffer.from(saltValue, "base64");
    const expectedHash = Buffer.from(hashValue, "base64");
    if (
      salt.length !== 16 ||
      expectedHash.length !== ARGON2_PARAMETERS.tagLength
    ) {
      await this.derivePassword(password, randomBytes(16));
      return false;
    }

    const actualHash = await this.derivePassword(password, salt);
    return timingSafeEqual(actualHash, expectedHash);
  }

  private derivePassword(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      argon2(
        "argon2id",
        {
          ...ARGON2_PARAMETERS,
          message: Buffer.from(password, "utf8"),
          nonce: salt,
        },
        (error, derivedKey) => (error ? reject(error) : resolve(derivedKey)),
      );
    });
  }

  private hashSessionToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
  }

  private toPublicUser(user: {
    id: string;
    email: string;
    displayName: string | null;
    createdAt: Date;
  }) {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      createdAt: user.createdAt,
    };
  }

  private containsControlCharacters(value: string): boolean {
    return Array.from(value).some((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f);
    });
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
