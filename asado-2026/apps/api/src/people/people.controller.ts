import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  areaSchema,
  personSchema,
  updatePersonSchema,
  type AreaInput,
  type JwtPayload,
  type PersonInput,
  type UpdatePersonInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Authed, Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { PeopleService } from "./people.service";

@Controller()
export class PeopleController {
  constructor(private readonly people: PeopleService) {}

  @Get("areas")
  @Authed()
  listAreas() {
    return this.people.listAreas();
  }

  @Post("areas")
  @Editor()
  createArea(
    @Body(new ZodValidationPipe(areaSchema)) dto: AreaInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.people.createArea(dto, u.sub);
  }

  @Patch("areas/:id")
  @Editor()
  updateArea(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(areaSchema.partial())) dto: Partial<AreaInput>,
    @CurrentUser() u: JwtPayload
  ) {
    return this.people.updateArea(id, dto, u.sub);
  }

  @Delete("areas/:id")
  @Editor()
  deleteArea(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.people.deleteArea(id, u.sub);
  }

  @Get("people")
  @Authed()
  listPeople() {
    return this.people.listPeople();
  }

  @Post("people")
  @Editor()
  createPerson(
    @Body(new ZodValidationPipe(personSchema)) dto: PersonInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.people.createPerson(dto, u.sub);
  }

  @Patch("people/:id")
  @Editor()
  updatePerson(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updatePersonSchema)) dto: UpdatePersonInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.people.updatePerson(id, dto, u.sub);
  }

  @Delete("people/:id")
  @Editor()
  deletePerson(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.people.deletePerson(id, u.sub);
  }
}
