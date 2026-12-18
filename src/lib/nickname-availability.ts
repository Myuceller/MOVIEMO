/** 닉네임을 아직 아무도 쓰지 않는지 서버에 묻는다. 확인하지 못하면 오류를 던진다. */
export async function fetchNicknameAvailable(nickname: string, signal?: AbortSignal): Promise<boolean> {
  const response = await fetch(`/api/public/nickname?${new URLSearchParams({ name: nickname.trim() })}`, { signal });
  if (!response.ok) throw new Error("닉네임을 확인하지 못했어요.");
  const body = await response.json() as { available?: unknown };
  return body.available === true;
}
