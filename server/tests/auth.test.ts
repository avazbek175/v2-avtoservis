import { beforeEach, describe, expect, it } from "vitest";
import { api, beare, createSuperAdmin, login, resetDatabase } from "./helpers";

const SETUP_SECRET = "test-setup-secret";

async function runSetup(overrides: Record<string, unknown> = {}) {
  return api()
    .post("/api/auth/setup")
    .send({
      secret: SETUP_SECRET,
      fullName: "Boss Admin",
      username: "boss",
      password: "password123",
      email: "boss@example.com",
      ...overrides,
    });
}

describe("auth & setup", () => {
  beforeEach(async () => {
    await resetDatabase();
  });

  it("creates the first super admin and blocks a second setup", async () => {
    const status = await api().get("/api/auth/setup-status");
    expect(status.status).toBe(200);
    expect(status.body.needsSetup).toBe(true);
    expect(status.body.requiresSecret).toBe(true);

    const created = await runSetup();
    expect(created.status).toBe(201);
    expect(created.body.user.username).toBe("boss");
    expect(created.body.user.isSuperAdmin).toBe(true);
    expect(typeof created.body.token).toBe("string");

    const after = await api().get("/api/auth/setup-status");
    expect(after.body.needsSetup).toBe(false);

    const again = await runSetup({ username: "boss2" });
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("ALREADY_SETUP");
  });

  it("rejects a wrong setup secret", async () => {
    const response = await api()
      .post("/api/auth/setup")
      .send({ secret: "nope", fullName: "Boss", username: "boss", password: "password123" });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe("INVALID_SETUP_SECRET");
  });

  it("logs in with valid credentials and rejects bad ones", async () => {
    await createSuperAdmin();

    const bad = await api().post("/api/auth/login").send({ username: "admin", password: "wrong-password" });
    expect(bad.status).toBe(401);
    expect(bad.body.code).toBe("INVALID_CREDENTIALS");

    const token = await login("admin", "admin-password-123");
    expect(token).toBeTruthy();

    const me = await beare(api().get("/api/auth/me"), token);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe("admin");
    expect(me.body.user.isSuperAdmin).toBe(true);

    const noAuth = await api().get("/api/auth/me");
    expect(noAuth.status).toBe(401);
  });

  it("changes the password and invalidates existing sessions", async () => {
    const setup = await runSetup();
    const token = setup.body.token as string;

    const wrong = await beare(api().post("/api/admin/change-password"), token).send({
      currentPassword: "not-the-password",
      newPassword: "newpassword123",
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe("INVALID_PASSWORD");

    const changed = await beare(api().post("/api/admin/change-password"), token).send({
      currentPassword: "password123",
      newPassword: "newpassword123",
    });
    expect(changed.status).toBe(200);

    const oldToken = await beare(api().get("/api/auth/me"), token);
    expect(oldToken.status).toBe(401);

    const oldPassword = await api().post("/api/auth/login").send({ username: "boss", password: "password123" });
    expect(oldPassword.status).toBe(401);

    const newToken = await login("boss", "newpassword123");
    expect(newToken).toBeTruthy();
  });

  it("lets a master apply and an admin approve the application", async () => {
    const applied = await api().post("/api/auth/apply").send({
      fullName: "Master One",
      phone: "+998901112233",
      email: "master1@example.com",
      username: "master1",
      password: "masterpass123",
      specialty: "Motor",
      message: "Tajribali ustaman",
    });
    expect(applied.status).toBe(201);

    await createSuperAdmin();
    const token = await login("admin", "admin-password-123");

    const list = await beare(api().get("/api/admin/applications?status=pending"), token);
    expect(list.status).toBe(200);
    expect(list.body.items).toHaveLength(1);
    const applicationId = list.body.items[0].id as number;

    const approved = await beare(api().post(`/api/admin/applications/${applicationId}/approve`), token);
    expect(approved.status).toBe(201);
    expect(approved.body.role).toBe("master");

    const masterToken = await login("master1", "masterpass123");
    const masterMe = await beare(api().get("/api/auth/me"), masterToken);
    expect(masterMe.body.user.isSuperAdmin).toBe(false);

    const secondApprove = await beare(api().post(`/api/admin/applications/${applicationId}/approve`), token);
    expect(secondApprove.status).toBe(409);
  });
});
