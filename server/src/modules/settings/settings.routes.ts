import { Router } from "express";
import { z } from "zod";
import { ApiError } from "../../lib/errors";
import { asyncHandler } from "../../lib/http";
import { parseBody } from "../../middleware/validate";
import { isSettingKey } from "../../lib/settings";
import { authorizePermission, isSuperAdmin } from "../../auth/middleware";
import { getSettingsMap, saveSetting } from "./settings.service";

const router = Router();

function settingKey(value: string) {
  if (!isSettingKey(value)) throw new ApiError(404, "Sozlama topilmadi");
  return value;
}

/** v1 bug fixed: this endpoint now returns merged defaults + saved values. */
router.get(
  "/",
  authorizePermission("settings"),
  asyncHandler(async (_req, res) => {
    res.json(await getSettingsMap());
  }),
);

router.get(
  "/:key",
  authorizePermission("settings"),
  asyncHandler(async (req, res) => {
    const key = settingKey(req.params.key);
    if (key === "worklog" && !isSuperAdmin(req)) {
      throw new ApiError(403, "Bu sozlama faqat super admin uchun", "FORBIDDEN");
    }
    const settings = await getSettingsMap();
    res.json(settings[key]);
  }),
);

router.put(
  "/:key",
  authorizePermission("settings"),
  asyncHandler(async (req, res) => {
    const key = settingKey(req.params.key);
    if (key === "worklog" && !isSuperAdmin(req)) {
      throw new ApiError(403, "Bu sozlama faqat super admin uchun", "FORBIDDEN");
    }
    const body = parseBody(z.object({ value: z.unknown() }), req);
    const saved = await saveSetting(key, body.value);
    res.json(saved);
  }),
);

export default router;
