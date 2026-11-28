// Public surface of workflow. Other modules import only from here (ADR-0001 R2).
export { WorkflowModule } from './workflow.module';
export type { CaseChannel, CaseStage } from './case.entity';
export { CASE_ACTIONS, CasesService, submittedAction } from './cases.service';
