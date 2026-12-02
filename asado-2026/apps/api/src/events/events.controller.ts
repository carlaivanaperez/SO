import { Body, Controller, Get, NotFoundException, Param, Patch, Post } from "@nestjs/common";
import {
  closingSchema,
  eventSchema,
  updateEventSchema,
  type ClosingInput,
  type EventInput,
  type JwtPayload,
  type UpdateEventInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Authed, Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { EventsService, toEventDTO } from "./events.service";

@Controller("events")
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  @Authed()
  list() {
    return this.events.list();
  }

  @Get("current")
  @Authed()
  async current() {
    const e = await this.events.current();
    if (!e) throw new NotFoundException("Todavía no hay ningún evento cargado");
    return toEventDTO(e);
  }

  @Get(":id")
  @Authed()
  async get(@Param("id") id: string) {
    return toEventDTO(await this.events.get(id));
  }

  @Post()
  @Editor()
  create(@Body(new ZodValidationPipe(eventSchema)) dto: EventInput, @CurrentUser() u: JwtPayload) {
    return this.events.create(dto, u.sub);
  }

  @Patch(":id")
  @Editor()
  update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateEventSchema)) dto: UpdateEventInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.events.update(id, dto, u.sub);
  }

  @Patch(":id/closing")
  @Editor()
  closing(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(closingSchema)) dto: ClosingInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.events.setClosing(id, dto, u.sub);
  }
}
