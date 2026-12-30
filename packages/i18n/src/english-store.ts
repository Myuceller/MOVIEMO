// 브라우저는 영어 화면에 진입할 때만 읽기 전용 사전을 연결한다.
export let englishMessages: Readonly<Record<string, string>> | undefined;

export function registerEnglishMessages(messages: Readonly<Record<string, string>>) {
  englishMessages = messages;
}
