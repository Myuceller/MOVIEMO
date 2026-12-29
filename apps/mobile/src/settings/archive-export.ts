import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import { File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import { isAvailableAsync, shareAsync } from "expo-sharing";
import { personalArchiveState } from "@moviemo/domain";
import type { PersonalArchive } from "@moviemo/types";

export async function shareArchive(userId: string, archive: PersonalArchive) {
  const t = getTranslator(getClientLocale());
  if (!await isAvailableAsync()) throw new Error(t("파일 공유를 지원하지 않는 기기예요."));
  const backup = {
    ...personalArchiveState(userId, archive),
    journals: { [userId]: {} },
    journalAssets: {},
  };
  const file = new File(Paths.cache, "moviemo-backup-" + randomUUID() + ".json");
  try {
    await file.write(JSON.stringify(backup, null, 2));
    await shareAsync(file.uri, {
      mimeType: "application/json",
      UTI: "public.json",
      dialogTitle: t("무비모 기록 파일 저장"),
    });
  } finally {
    if (file.exists) file.delete();
  }
}
