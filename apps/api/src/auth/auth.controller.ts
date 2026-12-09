import { Body, Controller, Inject, Post, UseGuards } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";
import { AuthService } from "./auth.service";

@Controller("auth")
export class AuthController {
  constructor(@Inject(AuthService) private readonly authService: AuthService) {}

  @Post("register")
  @UseGuards(ThrottlerGuard)
  register(@Body() input: unknown) {
    return this.authService.register(input);
  }
}
