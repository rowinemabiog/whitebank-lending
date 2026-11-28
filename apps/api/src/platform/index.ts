// Public surface of platform. Other modules import only from here (ADR-0001 R2).
export { PlatformModule } from './platform.module';
export { BusinessDaysService } from './business-days.service';
export { CurrentStaff, Public, Roles, STAFF_ROLES } from './auth';
export type { StaffPrincipal, StaffRole } from './auth';
