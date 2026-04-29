/**
 * src/controllers/uploadController.ts
 *
 * Request handlers for file upload endpoints.
 * Currently handles tenant logo uploads; extend for other upload types as needed.
 *
 * Multer middleware (defined in routes/upload.ts) runs before these handlers.
 * By the time a handler is called:
 *   - The file has been validated (type + size) and stored in req.file.buffer
 *   - Any multer errors have already been caught and returned as 400 responses.
 */

import { Response } from "express";
import { AuthenticatedRequest } from "../types";
import { uploadLogoToS3 } from "../services/s3Service";

/**
 * POST /api/upload/logo
 *
 * Accepts a single image file (multipart/form-data field name: "logo"),
 * uploads it to AWS S3 via the s3Service, and returns the public URL.
 *
 * The caller (frontend) should store the returned URL and pass it as the
 * `logo` field when creating or updating a tenant.
 *
 * Preconditions enforced by multer middleware:
 *   - File must be present (req.file is guaranteed non-null here)
 *   - MIME type must be an allowed image type
 *   - File size must be ≤ 5 MB
 *
 * @param req - Authenticated Express request with req.file populated by multer.
 * @param res - Express response.
 */
export async function uploadLogo(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  /** req.file is injected by multer's upload.single("logo") middleware. */
  if (!req.file) {
    res.status(400).json({
      success: false,
      error: {
        code: "NO_FILE",
        message: 'No file uploaded. Send the image as multipart field "logo".',
      },
    });
    return;
  }

  /** Raw bytes of the uploaded image, held in memory by multer's memoryStorage(). */
  const { buffer, mimetype } = req.file;

  /** Public S3 URL returned after a successful upload. */
  const url = await uploadLogoToS3(buffer, mimetype);

  res.status(200).json({
    success: true,
    data: { url },
    message: "Logo uploaded successfully.",
  });
}
