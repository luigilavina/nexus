import {
  Inject,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { getSessionTokenFromCookieHeader } from "./session-security";

interface AuthenticatedRequest {
  headers: { cookie?: string };
  user?: { id: string; email: string; displayName: string | null };
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    request.user = await this.authService.getSession(
      getSessionTokenFromCookieHeader(request.headers.cookie),
    );
    return true;
  }
}
