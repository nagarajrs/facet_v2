/**
 * src/controllers/tenantRoleController.ts
 *
 * Tenant-portal handlers for a tenant's own custom roles (Role Masters page).
 * Distinct from the read-only GET /api/tenant/roles (dropdown consumer,
 * handled by employeeController.getRoles) — these are the CRUD endpoints.
 */

import { Response } from "express";
import { validationResult } from "express-validator";
import { AuthenticatedRequest } from "../types";
import * as tenantRoleService from "../services/tenantRoleService";
import { asyncHandler } from "../middleware/asyncHandler";

function validate(req: AuthenticatedRequest, res: Response): boolean {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    res.status(400).json({ success: false, errors: errors.array() });
    return false;
  }
  return true;
}

/** GET /api/tenant/roles/manage */
async function _list(req: AuthenticatedRequest, res: Response): Promise<void> {
  const roleList = await tenantRoleService.listRolesForTenant(req.tenantUser!.tenantId);
  res.json({ success: true, data: roleList, message: "Roles retrieved." });
}

/** POST /api/tenant/roles */
async function _create(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const { name, description } = req.body as { name: string; description?: string };
  const role = await tenantRoleService.createTenantRole(req.tenantUser!.tenantId, name, description);
  res.status(201).json({ success: true, data: role, message: "Role created successfully." });
}

/** PUT /api/tenant/roles/:id */
async function _update(req: AuthenticatedRequest, res: Response): Promise<void> {
  if (!validate(req, res)) return;
  const role = await tenantRoleService.updateTenantRole(req.tenantUser!.tenantId, req.params.id, req.body);
  res.json({ success: true, data: role, message: "Role updated successfully." });
}

/** DELETE /api/tenant/roles/:id */
async function _remove(req: AuthenticatedRequest, res: Response): Promise<void> {
  await tenantRoleService.deleteTenantRole(req.tenantUser!.tenantId, req.params.id);
  res.status(204).send();
}

export const list = asyncHandler(_list);
export const create = asyncHandler(_create);
export const update = asyncHandler(_update);
export const remove = asyncHandler(_remove);
