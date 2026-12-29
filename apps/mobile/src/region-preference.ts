import { File, Paths } from "expo-file-system";
import { isRegionCode } from "@moviemo/i18n/region";

function preferenceFile() {
  return new File(Paths.document, "moviemo-watch-region");
}

export function readRegionPreference() {
  try {
    const file = preferenceFile();
    const region = file.exists ? file.textSync() : null;
    return isRegionCode(region) ? region : "auto";
  } catch {
    return "auto";
  }
}

export function saveRegionPreference(region: string) {
  try {
    preferenceFile().writeSync(region);
  } catch {
    // 기기에 저장할 수 없는 경우에도 현재 선택은 유지한다.
  }
}
