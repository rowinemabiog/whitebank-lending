// Public surface of self-service. Other modules import only from here (ADR-0001 R2).
export { SelfServiceModule } from './self-service.module';
export { OffersService, type QuotedOffer } from './offers.service';
