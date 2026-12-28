import Constants from "expo-constants";
import { Platform } from "react-native";
import { readServerOrigin } from "./navigation";

const localHost = Platform.OS === "android" ? "10.0.2.2" : "localhost";
const developmentHost = __DEV__ ? Constants.expoConfig?.hostUri || localHost : undefined;
export const serverOrigin = readServerOrigin(
  process.env.EXPO_PUBLIC_API_URL, developmentHost, process.env.EXPO_PUBLIC_BUILD_CHANNEL,
);
