import { describe, expect, it } from "vitest";
import { prescriptionService } from "../../src/services/frontend/prescription.service";
import { drugService } from "../../src/services/frontend/drug.service";
import { mapHttpStatusToError } from "../../src/services/api-client";

describe("Frontend business & safety invariants", () => {
it("blocks analysis before confirmation and after editing confirmed draft", async () => {
const created = await prescriptionService.createAndRunMockOcr({
  title: "Test don thuoc",
  profileId: "profile-self",
  imageName: "test.png",
  imageDataUrl: null,
});

await expect(
  prescriptionService.analyzeConfirmedPrescription(created.data.id)
).rejects.toMatchObject({ status: 409 });

const confirmed = await prescriptionService.confirmPrescription(
  created.data.id,
  created.data.items
);
expect(confirmed.data.isConfirmedForAnalysis).toBe(true);

const edited = await prescriptionService.saveDraftItems(created.data.id, [
  {
    ...created.data.items[0],
    rawDrugName: "Panadol Extra (Da sua)",
  },
]);
expect(edited.data.isConfirmedForAnalysis).toBe(false);
expect(edited.data.revision).toBe(confirmed.data.revision + 1);
});

it("marks missing dosage as UNKNOWN and never claims absolute safety when no interactions found", async () => {
const created = await prescriptionService.createAndRunMockOcr({
  title: "Test lieu thieu",
  profileId: "profile-self",
  imageName: "manual.png",
  imageDataUrl: null,
  manualItems: [
    {
      drugName: "Thuoc thu nghiem",
      dosePerTime: "",
      timesPerDay: "",
    },
  ],
});

await prescriptionService.confirmPrescription(created.data.id, created.data.items);
const analyzed = await prescriptionService.analyzeConfirmedPrescription(created.data.id);

expect(analyzed.data.unknownItems.length).toBeGreaterThan(0);
expect(analyzed.data.dosageChecks[0].status).toBe("UNKNOWN");
expect(analyzed.data.overallStatusNote.toLowerCase()).not.toContain("an toàn tuyệt đối");
});

it("searches drugs and maps HTTP 409 error cleanly", async () => {
const search = await drugService.searchDrugs({ query: "Paracetamol" });
expect(search.data.items.length).toBeGreaterThan(0);

const err409 = mapHttpStatusToError(409);
expect(err409.status).toBe(409);
expect(err409.requiresReconfirmation).toBe(true);
});
});
