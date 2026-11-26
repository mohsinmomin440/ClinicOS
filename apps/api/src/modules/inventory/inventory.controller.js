import { asyncHandler, sendSuccess } from '../../utils/errors.js';
import * as service from './inventory.service.js';

export const listItems = asyncHandler(async (req, res) => {
  const data = await service.listInventoryItems(req.tenantId);
  return sendSuccess(res, { message: 'Inventory items loaded', data });
});

export const createItem = asyncHandler(async (req, res) => {
  const data = await service.createInventoryItem(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Inventory item created', data });
});

export const adjustItem = asyncHandler(async (req, res) => {
  const data = await service.adjustInventoryItem(req.tenantId, req.user.id, req.params.id, req.body);
  return sendSuccess(res, { message: 'Inventory adjusted', data });
});

export const listSuppliers = asyncHandler(async (req, res) => {
  const data = await service.listSuppliers(req.tenantId);
  return sendSuccess(res, { message: 'Suppliers loaded', data });
});

export const createSupplier = asyncHandler(async (req, res) => {
  const data = await service.createSupplier(req.tenantId, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Supplier created', data });
});

export const listPurchaseOrders = asyncHandler(async (req, res) => {
  const data = await service.listPurchaseOrders(req.tenantId);
  return sendSuccess(res, { message: 'Purchase orders loaded', data });
});

export const createPurchaseOrder = asyncHandler(async (req, res) => {
  const data = await service.createPurchaseOrder(req.tenantId, req.user.id, req.body);
  return sendSuccess(res, { statusCode: 201, message: 'Purchase order created', data });
});

export const receivePurchaseOrder = asyncHandler(async (req, res) => {
  const data = await service.receivePurchaseOrder(req.tenantId, req.user.id, req.params.id);
  return sendSuccess(res, { message: 'Goods received into stock', data });
});

export const listMovements = asyncHandler(async (req, res) => {
  const data = await service.listStockMovements(req.tenantId);
  return sendSuccess(res, { message: 'Stock ledger loaded', data });
});
