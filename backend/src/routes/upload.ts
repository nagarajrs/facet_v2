/**
 * src/routes/upload.ts
 *
 * Express router for file upload endpoints.
 *
 * Routes:
 *   POST /api/upload/logo  – Upload a tenant logo image to S3
 *
 * Multer is configured here with:
 *   - Memory storage: files are buffered in RAM before being sent to S3
 *     (avoids writing to disk inside the container)
 *   - File filter: rejects non-image MIME types before the buffer is even read
 *   - Size limit: 5 MB maximum to prevent memory exhaustion
 *
 * Multer errors (wrong type, too large) are caught in a wrapper so they return
 * clean JSON responses instead of Express's default HTML error page.
 */

import { Router, Request, Response, NextFunction } from "express";
import multer, { MulterError } from "multer";
import { uploadLogo } from "../controllers/uploadController";
import { AuthenticatedRequest } from "../types";
import { ALLOWED_IMAGE_TYPES, MAX_LOGO_BYTES } from "../services/s3Service";

/** Express router instance for upload routes. */
const router = Router();

/**
 * Multer instance configured with:
 *   - memoryStorage: buffers the file in req.file.buffer (no disk I/O)
 *   - fileFilter: enforces allowed image MIME types
 *   - limits.fileSize: 5 MB cap enforced before the file is fully read
 */
const upload = multer({
  /** Store file bytes in memory rather than writing to the container filesystem. */
  storage: multer.memoryStorage(),

  /**
   * Rejects files whose reported MIME type is not an allowed image type.
   * Note: MIME type is self-reported by the client — backend should treat
   * uploaded content as untrusted. For extra security, a magic-bytes check
   * (e.g. using the `file-type` package) can be added later.
   *
   * @param _req  - Express request (unused).
   * @param file  - Multer file descriptor with mimetype populated.
   * @param cb    - Callback: cb(null, true) to accept, cb(error) to reject.
   */
  fileFilter: (
    _req: Request,
    file: Express.Multer.File,
    cb: multer.FileFilterCallback
  ) => {
    if (ALLOWED_IMAGE_TYPES.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Invalid file type "${file.mimetype}". Allowed types: JPEG, PNG, GIF, WebP, SVG.`
        )
      );
    }
  },

  /** Hard cap on upload size. Multer streams and aborts before reading the full body. */
  limits: { fileSize: MAX_LOGO_BYTES },
});

/**
 * POST /api/upload/logo
 *
 * Accepts a single image file in the multipart/form-data field "logo".
 * Multer middleware runs first; its errors are caught inline and returned
 * as structured JSON rather than propagated to the global error handler.
 */
router.post(
  "/logo",
  /**
   * Inline middleware that wraps multer's upload.single() so we can
   * intercept MulterError instances and return them as structured JSON.
   * Without this wrapper, multer errors would reach Express's default
   * HTML error page instead of the API's JSON error envelope.
   */
  (req: Request, res: Response, next: NextFunction) => {
    upload.single("logo")(req, res, (err: unknown) => {
      if (err instanceof MulterError) {
        /** Multer-specific errors (file too large, unexpected field name, etc.). */
        const code =
          err.code === "LIMIT_FILE_SIZE" ? "FILE_TOO_LARGE" : "UPLOAD_ERROR";
        const message =
          err.code === "LIMIT_FILE_SIZE"
            ? "File size exceeds the 5 MB limit."
            : err.message;
        res.status(400).json({ success: false, error: { code, message } });
        return;
      }

      if (err instanceof Error) {
        /** fileFilter rejection — invalid MIME type. */
        res
          .status(400)
          .json({ success: false, error: { code: "INVALID_FILE_TYPE", message: err.message } });
        return;
      }

      /** No error — proceed to the controller. */
      next();
    });
  },

  /** Upload controller — runs only if multer accepted the file. */
  (req: Request, res: Response, next: NextFunction) =>
    uploadLogo(req as AuthenticatedRequest, res).catch(next)
);

export default router;
