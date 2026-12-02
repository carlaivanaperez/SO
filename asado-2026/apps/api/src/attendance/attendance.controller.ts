import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  attendanceSchema,
  updateAttendanceSchema,
  type AttendanceInput,
  type JwtPayload,
  type UpdateAttendanceInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Authed, Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { AttendanceService } from "./attendance.service";

@Controller()
export class AttendanceController {
  constructor(private readonly svc: AttendanceService) {}

  @Get("events/:eventId/attendance")
  @Authed()
  list(@Param("eventId") eventId: string) {
    return this.svc.list(eventId);
  }

  @Post("events/:eventId/attendance")
  @Editor()
  create(
    @Param("eventId") eventId: string,
    @Body(new ZodValidationPipe(attendanceSchema)) dto: AttendanceInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.create(eventId, dto, u.sub);
  }

  @Post("events/:eventId/attendance/invite-all")
  @Editor()
  inviteAll(@Param("eventId") eventId: string, @CurrentUser() u: JwtPayload) {
    return this.svc.inviteAll(eventId, u.sub);
  }

  @Patch("attendance/:id")
  @Editor()
  update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateAttendanceSchema)) dto: UpdateAttendanceInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.update(id, dto, u.sub);
  }

  @Delete("attendance/:id")
  @Editor()
  remove(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.svc.remove(id, u.sub);
  }
}
