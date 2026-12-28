import { useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useRef } from "react";
import { AppState, Platform, Vibration } from "react-native";

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Metro가 번들에 포함할 효과음
const printSound = require("../assets/print-done.wav");

// 출력 한 번에 한 번만 알린다. 페이지 전환과 무음 해제는 새 출력이 아니다.
export function usePrintCompletion(soundEnabled: boolean, vibrationEnabled: boolean) {
  const player = useAudioPlayer(soundEnabled ? printSound : null);
  const notifiedId = useRef(0);
  const pendingPlayback = useRef<number | null>(null);
  useEffect(() => () => {
    // 플레이어가 교체되거나 화면을 닫으면 대기하던 재생 요청도 취소한다.
    pendingPlayback.current = null;
  }, [player]);
  return useCallback((printId: number) => {
    if (printId <= notifiedId.current) return;
    notifiedId.current = printId;
    pendingPlayback.current = null;
    if (AppState.currentState !== "active") return;
    if (Platform.OS === "ios" && vibrationEnabled) Vibration.vibrate(100);
    if (!soundEnabled) return;
    try {
      pendingPlayback.current = printId;
      player.seekTo(0).then(() => {
        if (pendingPlayback.current === printId && AppState.currentState === "active") player.play();
      }).catch(() => {});
    } catch {
      // 오디오 장치가 준비되지 않아도 이미지 출력과 공유는 계속한다.
    }
  }, [player, soundEnabled, vibrationEnabled]);
}
