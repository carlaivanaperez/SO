import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  itemSchema,
  updateItemSchema,
  type ItemInput,
  type JwtPayload,
  type UpdateItemInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Authed, Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { ItemsService } from "./items.service";

@Controller()
export class ItemsController {
  constructor(private readonly svc: ItemsService) {}

  @Get("events/:eventId/items")
  @Authed()
  list(@Param("eventId") eventId: string) {
    return this.svc.list(eventId);
  }

  @Post("events/:eventId/items")
  @Editor()
  create(
    @Param("eventId") eventId: string,
    @Body(new ZodValidationPipe(itemSchema)) dto: ItemInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.create(eventId, dto, u.sub);
  }

  @Patch("items/:id")
  @Editor()
  update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateItemSchema)) dto: UpdateItemInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.update(id, dto, u.sub);
  }

  @Delete("items/:id")
  @Editor()
  remove(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.svc.remove(id, u.sub);
  }
}
