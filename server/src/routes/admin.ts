import { Router } from "express";
import { authenticate, authorizePermission, requireSuperAdmin } from "../auth/middleware";
import { changePasswordHandler } from "../modules/auth/auth.routes";
import { dashboardHandler } from "../modules/dashboard/dashboard.routes";
import settingsRouter from "../modules/settings/settings.routes";
import servicesRouter from "../modules/services/services.routes";
import usersRouter from "../modules/users/users.routes";
import applicationsRouter from "../modules/applications/applications.routes";
import worklogsRouter from "../modules/worklogs/worklogs.routes";
import debtsRouter from "../modules/debts/debts.routes";
import expensesRouter from "../modules/expenses/expenses.routes";
import inventoryRouter from "../modules/inventory/inventory.routes";
import auditRouter from "../modules/audit/audit.routes";
import { adminMediaRouter, adminUploadRouter } from "../modules/media/media.routes";
import { diagnosticsResetHandler, opsHealthHandler } from "../modules/ops/ops.routes";

const router = Router();

router.use(authenticate);

router.get("/dashboard", dashboardHandler);
router.post("/change-password", changePasswordHandler);

router.use("/settings", authorizePermission("settings"), settingsRouter);
router.use("/services", authorizePermission("services"), servicesRouter);
router.use("/worklogs", authorizePermission("worklogs"), worklogsRouter);
router.use("/debts", authorizePermission("debts"), debtsRouter);
router.use("/expenses", requireSuperAdmin, expensesRouter);
router.use("/inventory", requireSuperAdmin, inventoryRouter);
router.use("/users", requireSuperAdmin, usersRouter);
router.use("/applications", requireSuperAdmin, applicationsRouter);
router.use("/audit", auditRouter);

router.use("/uploads", authorizePermission("media"), adminUploadRouter);
router.use("/media", authorizePermission("media"), adminMediaRouter);

router.get("/health", requireSuperAdmin, opsHealthHandler);
router.post("/diagnostics/reset", requireSuperAdmin, diagnosticsResetHandler);

export default router;
