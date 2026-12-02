import { Controller, Get } from "@nestjs/common";
import { PublicService } from "./public.service";

@Controller("public")
export class PublicController {
  constructor(private readonly svc: PublicService) {}

  @Get("event")
  event() {
    return this.svc.currentEvent();
  }
}
