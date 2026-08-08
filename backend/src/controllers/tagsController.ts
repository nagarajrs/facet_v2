/**
 * src/controllers/tagsController.ts
 *
 * Manages platform-level document tags (stored in public.document_tags).
 * Read access is open to all authenticated tenant users.
 * Write access requires admin JWT (platform console).
 */

import { Response } from "express";
import { eq } from "drizzle-orm";
import { db } from "../config/database";
import { documentTags } from "../db/schema";
import { AuthenticatedRequest } from "../types";
import { asyncHandler } from "../middleware/asyncHandler";

/** GET /api/tenant/tags — list all available document tags */
async function _listTags(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tags = await db
    .select({ id: documentTags.id, name: documentTags.name })
    .from(documentTags)
    .orderBy(documentTags.name);
  res.json({ success: true, data: tags });
}

/** GET /api/tags — admin console: list all document tags */
async function _listTagsAdmin(req: AuthenticatedRequest, res: Response): Promise<void> {
  const tags = await db.select().from(documentTags).orderBy(documentTags.name);
  res.json({ success: true, data: tags });
}

/** POST /api/tags — admin console: create a tag */
async function _createTag(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { name } = req.body as { name: string };
  const [tag] = await db
    .insert(documentTags)
    .values({ name: name.trim() })
    .onConflictDoNothing()
    .returning();
  if (!tag) {
    res.status(409).json({ success: false, error: { code: "TAG_EXISTS", message: "A tag with that name already exists." } });
    return;
  }
  res.status(201).json({ success: true, data: tag });
}

/** DELETE /api/tags/:id — admin console: delete a tag */
async function _deleteTag(req: AuthenticatedRequest, res: Response): Promise<void> {
  const { id } = req.params;
  await db.delete(documentTags).where(eq(documentTags.id, id));
  res.json({ success: true, message: "Tag deleted." });
}

export const listTags = asyncHandler(_listTags);
export const listTagsAdmin = asyncHandler(_listTagsAdmin);
export const createTag = asyncHandler(_createTag);
export const deleteTag = asyncHandler(_deleteTag);
