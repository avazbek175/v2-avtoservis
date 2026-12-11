import { Router } from "express";
import { db } from "../../db";
import { ApiError } from "../../lib/errors";
import { asyncHandler } from "../../lib/http";
import { optionalAuth } from "../../auth/middleware";
import { streamObject } from "../../lib/storage";

const router = Router();

router.get(
  "/:filename",
  optionalAuth,
  asyncHandler(async (req, res) => {
    const filename = String(req.params.filename);
    if (!/^[A-Za-z0-9._-]+$/.test(filename)) throw new ApiError(404, "Rasm topilmadi");
    const expectedPath = `/api/workimages/${filename}`;

    const row = await db
      .prepare(
        `SELECT i.id, i.image_path, i.object_key, w.master_id, w.is_public, w.status
           FROM work_log_images i
           JOIN work_logs w ON w.id = i.work_log_id
          WHERE i.image_path = ? OR i.image_path = ?`,
      )
      .get<{
        id: number;
        image_path: string;
        object_key: string | null;
        master_id: number;
        is_public: boolean;
        status: string;
      }>(expectedPath, filename);

    if (!row) throw new ApiError(404, "Rasm topilmadi");

    const isPubliclyVisible = row.is_public && row.status === "Tugallangan";
    if (!isPubliclyVisible) {
      if (!req.user) throw new ApiError(401, "Bu rasmga kirish uchun login qiling", "UNAUTHORIZED");
      const allowed = req.user.role === "super_admin" || req.user.id === row.master_id;
      if (!allowed) throw new ApiError(403, "Bu rasmga ruxsatingiz yo'q", "FORBIDDEN");
      res.setHeader("Cache-Control", "private, no-store");
    } else {
      res.setHeader("Cache-Control", "public, max-age=86400");
    }

    await streamObject(res, { objectKey: row.object_key, url: row.image_path, filename });
  }),
);

export default router;
