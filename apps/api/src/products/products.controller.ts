import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { ApiNotFoundResponse, ApiOkResponse, ApiProperty, ApiTags } from '@nestjs/swagger';
import { formatMoney, type Decimal } from '../common/money';
import {
  CurrentChannel,
  CurrentStaff,
  STAFF_ROLES,
  StaffOrChannel,
  type ChannelPrincipal,
  type StaffPrincipal,
} from '../platform';
import {
  ProductsService,
  RISK_GRADES,
  type ProductTerms,
  type RiskGrade,
} from './products.service';

export class ProductRateDto {
  @ApiProperty({ enum: RISK_GRADES, example: 'A' })
  grade!: RiskGrade;

  @ApiProperty({
    example: '14.40',
    description: 'Nominal annual interest rate in percent, a decimal string (at least 2 decimals)',
  })
  annualRate!: string;
}

export class ProductDto {
  @ApiProperty({ example: 'PL' })
  code!: string;

  @ApiProperty({ type: 'integer', example: 1, description: 'Published version' })
  version!: number;

  @ApiProperty({ example: 'Personal loan' })
  name!: string;

  @ApiProperty({
    required: false,
    example: 'SIM-PL',
    description: 'Core banking product this product references. Staff callers only.',
  })
  coreProductCode?: string;

  @ApiProperty({ example: '20000.00', description: 'Minimum amount, a decimal string' })
  minAmount!: string;

  @ApiProperty({ example: '500000.00', description: 'Maximum amount, a decimal string' })
  maxAmount!: string;

  @ApiProperty({ type: 'integer', example: 6 })
  minTenorMonths!: number;

  @ApiProperty({ type: 'integer', example: 36 })
  maxTenorMonths!: number;

  @ApiProperty({ example: '1500.00', description: 'Fixed fee, a decimal string' })
  fee!: string;

  @ApiProperty({
    required: false,
    example: '300000.00',
    description: 'Amounts above this are not auto-approved, a decimal string. Staff callers only.',
  })
  autoApprovalLimit?: string;

  @ApiProperty({
    required: false,
    enum: ['off', 'shadow', 'live'],
    example: 'live',
    description: 'Staff callers only.',
  })
  automation?: 'off' | 'shadow' | 'live';

  @ApiProperty({ type: [ProductRateDto], description: 'One rate per risk grade, A to E' })
  rates!: ProductRateDto[];
}

const formatRateKeepingPrecision = (d: Decimal) => d.toFixed(Math.max(2, d.decimalPlaces()));

const toStaffDto = (p: ProductTerms): ProductDto => ({
  ...p,
  minAmount: formatMoney(p.minAmount),
  maxAmount: formatMoney(p.maxAmount),
  fee: formatMoney(p.fee),
  autoApprovalLimit: formatMoney(p.autoApprovalLimit),
  rates: p.rates.map((r) => ({
    grade: r.grade,
    annualRate: formatRateKeepingPrecision(r.annualRate),
  })),
});

// Channel callers get borrower terms only: the decisioning fields stay inside the bank.
const toChannelDto = (p: ProductTerms): ProductDto => {
  const dto = toStaffDto(p);
  delete dto.coreProductCode;
  delete dto.autoApprovalLimit;
  delete dto.automation;
  return dto;
};

@ApiTags('products')
@Controller('products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @StaffOrChannel(...STAFF_ROLES)
  @ApiOkResponse({ type: [ProductDto], description: 'Latest published version of each product' })
  async list(
    @CurrentStaff() staff: StaffPrincipal | undefined,
    @CurrentChannel() channel: ChannelPrincipal | undefined,
  ): Promise<ProductDto[]> {
    const toDto = staff ? toStaffDto : toChannelDto;
    return (await this.products.list((staff ?? channel)!.tenantId)).map(toDto);
  }

  @Get(':code')
  @StaffOrChannel(...STAFF_ROLES)
  @ApiOkResponse({ type: ProductDto, description: 'Latest published version of the product' })
  @ApiNotFoundResponse({ description: 'The tenant has no product with this code' })
  async get(
    @Param('code') code: string,
    @CurrentStaff() staff: StaffPrincipal | undefined,
    @CurrentChannel() channel: ChannelPrincipal | undefined,
  ): Promise<ProductDto> {
    const product = await this.products.getPublished((staff ?? channel)!.tenantId, code);
    if (!product) throw new NotFoundException('Product not found');
    return staff ? toStaffDto(product) : toChannelDto(product);
  }
}
