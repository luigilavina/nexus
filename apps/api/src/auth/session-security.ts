import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";

export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface RequestWithOrigin {
  headers: { origin?: string };
}

export interface SessionCookieOptions {
  httpOnly: boolean;
  secure: boolean;
  sameSite: "strict";
  path: string;
  maxAge: number;
}

export function getAllowedWebOrigin(): string {
  if (process.env.NODE_ENV === "production" && !process.env.WEB_ORIGIN) {
    throw new Error("WEB_ORIGIN must be configured in production.");
  }

  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  const parsed = new URL(origin);

  if (
    parsed.origin !== origin ||
    !["http:", "https:"].includes(parsed.protocol) ||
    (process.env.NODE_ENV === "production" && parsed.protocol !== "https:")
  ) {
    throw new Error("WEB_ORIGIN must be a single HTTP origin without a path.");
  }

  return origin;
}

export function getSessionCookieName(): string {
  return process.env.NODE_ENV === "production"
    ? "__Host-nexus_session"
    : "nexus_session";
}

export function getSessionTokenFromCookieHeader(
  cookieHeader: string | undefined,
): string | undefined {
  const cookieName = getSessionCookieName();
  const cookies = cookieHeader?.split(";") ?? [];

  for (const cookie of cookies) {
    const separator = cookie.indexOf("=");
    if (separator < 0 || cookie.slice(0, separator).trim() !== cookieName) {
      continue;
    }

    return cookie.slice(separator + 1).trim();
  }

  return undefined;
}

export function getSessionCookieOptions(): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: SESSION_TTL_MS,
  };
}

@Injectable()
export class RequestOriginGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithOrigin>();

    if (request.headers.origin !== getAllowedWebOrigin()) {
      throw new ForbiddenException("Untrusted request origin.");
    }

    return true;
  }
}
