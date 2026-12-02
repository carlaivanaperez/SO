import { Global, Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { RolesGuard } from "./roles.guard";

@Global()
@Module({
  imports: [
    JwtModule.register({
      global: true,
      // En producción main.ts exige JWT_SECRET; el fallback es solo para dev.
      secret: process.env.JWT_SECRET || "dev-secret-solo-local",
      signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? "12h" },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard],
  exports: [AuthService, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
