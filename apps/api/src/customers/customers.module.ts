import { Module } from '@nestjs/common';
import { CustomerImportFilesModule } from '../customer-imports/customer-import-files.module.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { ContractDocumentStorageService } from './contract-document-storage.service.js';

@Module({
  imports: [CustomerImportFilesModule],
  controllers: [CustomersController],
  providers: [CustomersService, ContractDocumentStorageService],
  exports: [CustomersService],
})
export class CustomersModule {}
