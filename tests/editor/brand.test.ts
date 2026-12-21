import { expect, it } from "vitest";
import { APP_DOMAIN, APP_NAME } from "@/lib/brand";
import { isPlannerHost } from "@/lib/planner-host";
import { isSatoriHost, satoriPath } from "@/lib/satori-host";

it("the app is called WriteSatori", () => {
  expect(APP_NAME).toBe("WriteSatori");
  expect(APP_DOMAIN).toBe("www.writesatori.com");
});

it("writesatori.com serves the writing app itself, not PromptSatori or The Daily Canvas", () => {
  for (const host of ["writesatori.com", "www.writesatori.com", "WWW.WRITESATORI.COM:443"]) {
    expect(isSatoriHost(host)).toBe(false);
    expect(isPlannerHost(host)).toBe(false);
  }
  // PromptSatori's own domains still route as before.
  expect(isSatoriHost("promptsatori.com")).toBe(true);
  expect(satoriPath("/")).toBe("/satori");
});
