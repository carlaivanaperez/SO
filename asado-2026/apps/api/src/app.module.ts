import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { AuthModule } from "./auth/auth.module";
import { AuditModule } from "./common/audit.module";
import { EventsModule } from "./events/events.module";
import { PeopleModule } from "./people/people.module";
import { AttendanceModule } from "./attendance/attendance.module";
import { TasksModule } from "./tasks/tasks.module";
import { ItemsModule } from "./items/items.module";
import { FinanceModule } from "./finance/finance.module";
import { ReportsModule } from "./reports/reports.module";
import { PublicModule } from "./public/public.module";
import { HealthController } from "./health.controller";

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuthModule,
    EventsModule,
    PeopleModule,
    AttendanceModule,
    TasksModule,
    ItemsModule,
    FinanceModule,
    ReportsModule,
    PublicModule,
  ],
  controllers: [HealthController],
})
export class AppModule {}
