import { Body, Controller, Delete, Get, Param, Patch, Post } from "@nestjs/common";
import {
  expenseSchema,
  paymentSchema,
  updateExpenseSchema,
  type ExpenseInput,
  type JwtPayload,
  type PaymentInput,
  type UpdateExpenseInput,
} from "@asado/shared";
import { ZodValidationPipe } from "../common/zod-validation.pipe";
import { Editor } from "../auth/access.decorators";
import { CurrentUser } from "../auth/current-user.decorator";
import { FinanceService } from "./finance.service";

// Todo lo de este controlador expone montos individuales: solo
// Administración y Organización (Consulta ve totales en /summary).
@Controller()
@Editor()
export class FinanceController {
  constructor(private readonly svc: FinanceService) {}

  @Get("events/:eventId/expenses")
  listExpenses(@Param("eventId") eventId: string) {
    return this.svc.listExpenses(eventId);
  }

  @Post("events/:eventId/expenses")
  createExpense(
    @Param("eventId") eventId: string,
    @Body(new ZodValidationPipe(expenseSchema)) dto: ExpenseInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.createExpense(eventId, dto, u.sub);
  }

  @Patch("expenses/:id")
  updateExpense(
    @Param("id") id: string,
    @Body(new ZodValidationPipe(updateExpenseSchema)) dto: UpdateExpenseInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.updateExpense(id, dto, u.sub);
  }

  @Delete("expenses/:id")
  removeExpense(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.svc.removeExpense(id, u.sub);
  }

  @Get("events/:eventId/payments")
  listPayments(@Param("eventId") eventId: string) {
    return this.svc.listPayments(eventId);
  }

  @Post("events/:eventId/payments")
  createPayment(
    @Param("eventId") eventId: string,
    @Body(new ZodValidationPipe(paymentSchema)) dto: PaymentInput,
    @CurrentUser() u: JwtPayload
  ) {
    return this.svc.createPayment(eventId, dto, u.sub);
  }

  @Delete("payments/:id")
  removePayment(@Param("id") id: string, @CurrentUser() u: JwtPayload) {
    return this.svc.removePayment(id, u.sub);
  }

  @Get("events/:eventId/division")
  division(@Param("eventId") eventId: string) {
    return this.svc.division(eventId);
  }

  @Get("events/:eventId/closing")
  closing(@Param("eventId") eventId: string) {
    return this.svc.closing(eventId);
  }
}
