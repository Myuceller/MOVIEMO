import { getTranslator } from "@moviemo/i18n";
import { getClientLocale } from "@moviemo/i18n/store";
import { Alert } from "react-native";
import { launchImageLibraryAsync } from "expo-image-picker";

export async function pickPhoto(withBase64: boolean) {
  const t = getTranslator(getClientLocale());
  try {
    const result = await launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.75,
      base64: withBase64,
    });
    if (result.canceled) return null;
    const image = result.assets[0];
    const maxBytes = 3 * 1024 * 1024;
    if ((image.fileSize ?? 0) > maxBytes || image.width * image.height > 20_000_000) {
      Alert.alert(t("더 작은 사진을 선택해 주세요"), t("3MB 이하의 사진을 사용할 수 있어요."));
      return null;
    }
    if (withBase64 && !image.base64) {
      Alert.alert(t("사진을 읽지 못했어요."));
      return null;
    }
    return image;
  } catch {
    Alert.alert(t("사진을 열지 못했어요"), t("기기 설정에서 무비모의 사진 접근 권한을 확인해 주세요."));
    return null;
  }
}
