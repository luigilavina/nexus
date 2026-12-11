import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { AuthService } from "./auth.service";
import {
  getSessionCookieName,
  getSessionCookieOptions,
  getSessionTokenFromCookieHeader,
  RequestOriginGuard,
  type SessionCookieOptions,
} from "./session-security";
import { SessionGuard } from "./session.guard";

interface AuthRequest {
  headers: { cookie?: string };
}

interface AuthenticatedAuthRequest extends AuthRequest {
  user: { id: string };
}

interface AuthResponse {
  cookie(name: string, value: string, options: SessionCookieOptions): void;
  clearCookie(
    name: string,
    options: Omit<SessionCookieOptions, "maxAge">,
  ): void;
}

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("register")
  @UseGuards(ThrottlerGuard)
  register(@Body() input: unknown) {
    return this.authService.register(input);
  }

  @Post("login")
  @UseGuards(RequestOriginGuard, ThrottlerGuard)
  async login(
    @Body() input: unknown,
    @Res({ passthrough: true }) response: AuthResponse,
  ) {
    const session = await this.authService.login(input);
    response.cookie(
      getSessionCookieName(),
      session.token,
      getSessionCookieOptions(),
    );

    return { user: session.user, expiresAt: session.expiresAt };
  }

  @Get("session")
  @Header("Cache-Control", "no-store")
  getSession(@Req() request: AuthRequest) {
    return this.authService.getSession(
      getSessionTokenFromCookieHeader(request.headers.cookie),
    );
  }

  @Patch("profile")
  @Header("Cache-Control", "no-store")
  @UseGuards(SessionGuard, RequestOriginGuard)
  updateProfile(
    @Req() request: AuthenticatedAuthRequest,
    @Body() input: unknown,
  ) {
    return this.authService.updateProfile(request.user.id, input);
  }

  @Post("logout")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(RequestOriginGuard)
  async logout(
    @Req() request: AuthRequest,
    @Res({ passthrough: true }) response: AuthResponse,
  ): Promise<void> {
    await this.authService.logout(
      getSessionTokenFromCookieHeader(request.headers.cookie),
    );
    response.clearCookie(getSessionCookieName(), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
    });
  }
}
