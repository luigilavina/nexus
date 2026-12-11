import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Inject,
  Patch,
  Post,
  Put,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ThrottlerGuard } from "@nestjs/throttler";
import { AuthService } from "./auth.service";
import {
  isSupportedProfilePhotoMediaType,
  MAX_PROFILE_PHOTO_BYTES,
  type UploadedProfilePhoto,
} from "./profile-photo";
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

  @Get("profile/photo")
  @Header("Cache-Control", "private, no-store")
  @Header("Pragma", "no-cache")
  @Header("X-Content-Type-Options", "nosniff")
  @UseGuards(SessionGuard)
  async getProfilePhoto(
    @Req() request: AuthenticatedAuthRequest,
  ): Promise<StreamableFile> {
    const photo = await this.authService.getProfilePhoto(request.user.id);
    return new StreamableFile(photo.imageData, {
      type: photo.mediaType,
      length: photo.imageData.byteLength,
    });
  }

  @Put("profile/photo")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  @UseInterceptors(
    FileInterceptor("photo", {
      limits: {
        fileSize: MAX_PROFILE_PHOTO_BYTES,
        files: 1,
        fields: 0,
        parts: 1,
      },
      fileFilter: (_request, file, callback) => {
        if (!isSupportedProfilePhotoMediaType(file.mimetype)) {
          callback(
            new BadRequestException("Unsupported profile photo format."),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
  )
  replaceProfilePhoto(
    @Req() request: AuthenticatedAuthRequest,
    @UploadedFile() file: UploadedProfilePhoto | undefined,
  ): Promise<void> {
    return this.authService.replaceProfilePhoto(request.user.id, file);
  }

  @Delete("profile/photo")
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseGuards(SessionGuard, RequestOriginGuard)
  deleteProfilePhoto(@Req() request: AuthenticatedAuthRequest): Promise<void> {
    return this.authService.deleteProfilePhoto(request.user.id);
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
