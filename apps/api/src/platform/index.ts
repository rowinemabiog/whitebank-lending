// Public surface of platform. Other modules import only from here (ADR-0001 R2).
export { PlatformModule } from './platform.module';
export { BusinessDaysService } from './business-days.service';
export {
  Channel,
  CurrentChannel,
  CurrentStaff,
  Public,
  Roles,
  STAFF_ROLES,
  StaffOrChannel,
  simulatedIdentityEnabled,
} from './auth';
export type { ChannelPrincipal, StaffPrincipal, StaffRole } from './auth';
