import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './pharmacy.service.js';

export const listMedicines = asyncHandler(async (req, res) => {
  const result = await service.listMedicines(req.tenantId, req.query);
  return sendSuccess(res, { message: 'Medicines loaded', data: result.items, meta: result.meta });
});

export const createMedicine = asyncHandler(async (req, res) => {
  const data = await service.createMedicine(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Medicine added to catalog', data });
});

export const addBatch = asyncHandler(async (req, res) => {
  const data = await service.addMedicineBatch(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Medicine batch received', data });
});

export const alerts = asyncHandler(async (req, res) => {
  const data = await service.getPharmacyAlerts(req.tenantId);
  return sendSuccess(res, { message: 'Pharmacy alerts computed', data });
});

export const queue = asyncHandler(async (req, res) => {
  const data = await service.listDispensingQueue(req.tenantId);
  return sendSuccess(res, { message: 'Pharmacy prescription queue loaded', data });
});

export const dispense = asyncHandler(async (req, res) => {
  const data = await service.dispensePrescription(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Medicines dispensed and billed', data });
});

export const adjustStock = asyncHandler(async (req, res) => {
  const data = await service.adjustBatchStock(req.tenantId, req.user.id, req.params.batchId, req.body);
  return sendSuccess(res, { message: 'Stock adjusted successfully', data });
});
