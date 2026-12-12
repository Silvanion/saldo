// @vitest-environment node
import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

// SEC-02: dane finansowe nie mogą trafiać do kopii Google ani transferu urządzenie-urządzenie.
describe("Android: polityka kopii systemowej", () => {
  const manifest = fs.readFileSync(path.resolve(__dirname, "../android/app/src/main/AndroidManifest.xml"), "utf8");
  const rules = fs.readFileSync(path.resolve(__dirname, "../android/app/src/main/res/xml/data_extraction_rules.xml"), "utf8");

  it("Auto Backup wyłączony, reguły wskazane", () => {
    expect(manifest).toContain('android:allowBackup="false"');
    expect(manifest).toContain('android:fullBackupContent="false"');
    expect(manifest).toContain('android:dataExtractionRules="@xml/data_extraction_rules"');
  });

  it("reguły wykluczają wszystkie domeny z kopii w chmurze i transferu", () => {
    for (const section of ["cloud-backup", "device-transfer"]) {
      const body = rules.split(`<${section}>`)[1].split(`</${section}>`)[0];
      for (const domain of ["root", "file", "database", "sharedpref", "external"]) {
        expect(body).toContain(`<exclude domain="${domain}" path="." />`);
      }
    }
  });
});
