import assert from "node:assert/strict";
import test from "node:test";
import { createSchema } from "../src/lib/backend/prescriptions";
import { emptyItem, itemPayload } from "../src/services/frontend/rx-live";

test("manual prescription draft defaults account medication status to ACTIVE", () => {
  const parsed = createSchema.parse({ profileId: "profile_123", title: "Đơn nhập tay" });
  assert.equal(parsed.defaultUsageStatus, "ACTIVE");
});

test("adding an empty manual row produces a clear validation error before PATCH", () => {
  const row = emptyItem();
  assert.throws(() => itemPayload(row, false), /Mỗi dòng thuốc cần tên thuốc/);
});

test("manual rows preserve the selected usage status in the PATCH payload", () => {
  const row = { ...emptyItem(), drugName: "Thuốc thử", usageStatus: "STOPPED" as const };
  assert.equal(itemPayload(row, false).usageStatus, "STOPPED");
});
