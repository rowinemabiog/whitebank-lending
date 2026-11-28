// Public surface of products. Other modules import only from here (ADR-0001 R2).
export { ProductsModule } from './products.module';
export { ProductsService, RISK_GRADES } from './products.service';
export type { ProductTerms, RiskGrade } from './products.service';
