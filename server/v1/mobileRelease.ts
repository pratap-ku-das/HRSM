import { Router } from "express";

export const androidRelease = Object.freeze({
  versionCode: 29,
  versionName: "1.4.9",
  downloadUrl:
    "https://hr.balajione.dev/downloads/OrbitHR.apk",
  sha256:
    "8a437ada5a215535af7153c5b0a07d66978c5ce9deb74068f6b70137d6bb7b7b",
  fileSizeBytes: 55483924,
  minSupportedVersionCode: 1,
  mandatory: false,
  releaseNotes:
    "Self-serve Company Workspace Registration from login, native Subscription & Plan Billing status view, User Base Roles management for admins, HR/Payroll workspace portal access alignment, and clear prompts when an account has no linked employee profile.",
  publishedAt: "2026-12-05",
});

export function createMobileReleaseRouter() {
  const router = Router();
  router.get("/mobile/android-release", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json({ data: androidRelease, meta: {} });
  });
  return router;
}
