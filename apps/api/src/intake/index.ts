// Public surface of intake. Other modules import only from here (ADR-0001 R2).
export { IntakeModule } from './intake.module';
export { CONSENT_TYPES, IntakeService } from './intake.service';
export type { ApplicationRecord, ConsentType, SubmitApplicationInput } from './intake.service';
