import { Controller, Get, Param } from "@nestjs/common";
import { Authed } from "../auth/access.decorators";
import { ReportsService } from "./reports.service";

@Controller()
export class ReportsController {
  constructor(private readonly svc: ReportsService) {}

  @Get("events/:eventId/summary")
  @Authed()
  summary(@Param("eventId") eventId: string) {
    return this.svc.summary(eventId);
  }
}
