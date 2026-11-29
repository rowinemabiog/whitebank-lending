// Public surface of workflow. Other modules import only from here (ADR-0001 R2).
export { WorkflowModule } from './workflow.module';
export { DOCUMENT_TYPES, type CaseChannel, type CaseStage, type DocumentType } from './case.entity';
export {
  CASE_ACTIONS,
  CasesService,
  SIMULATED_ACTIONS,
  simulatedActionFor,
  submittedAction,
  type SimulatedAction,
} from './cases.service';
