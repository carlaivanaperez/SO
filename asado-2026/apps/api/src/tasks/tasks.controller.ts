import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  taskSchema,
  updateTaskSchema,
  type JwtPayload,
  type TaskInput,
  type UpdateTaskInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Authed, Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { TasksService } from "./tasks.service";

@Controller()
export class TasksController {
  constructor(private readonly svc: TasksService) {}

  @Get("events/:eventId/tasks")
  @Authed()
  list(@Param("eventId") eventId: string) {
    return this.svc.list(eventId);
  }

  @Post("events/:eventId/tasks")
  @Editor()
  create(
    @Param("eventId") eventId: string,
    @Body(new ZodValidationPipe(taskSchema)) dto: TaskInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.create(eventId, dto, u.sub);
  }

  @Patch("tasks/:id")
  @Editor()
  update(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateTaskSchema)) dto: UpdateTaskInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.update(id, dto, u.sub);
  }

  @Delete("tasks/:id")
  @Editor()
  remove(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.svc.remove(id, u.sub);
  }
}
