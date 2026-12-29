export type VisibleResult<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T; refreshError?: string };

interface RequestOptions<T> {
  fetchData: (signal: AbortSignal) => Promise<T>;
  publish: (result: VisibleResult<T>) => void;
  describeError: (error: unknown) => { message: string; retryable: boolean };
  revalidateAccess: boolean;
}

// 화면을 떠나기 전에 시작한 요청이 돌아와도 이전 권한으로 읽은 메모를 다시 표시하지 않는다.
export function createVisibleRequest<T>({ fetchData, publish, describeError, revalidateAccess }: RequestOptions<T>) {
  let active: AbortController | undefined;
  let lastResult: VisibleResult<T> = { status: "loading" };

  function update(result: VisibleResult<T>) {
    lastResult = result;
    publish(result);
  }

  function cancel() {
    active?.abort();
    active = undefined;
  }

  async function load() {
    if (active) return;
    const request = new AbortController();
    active = request;
    try {
      const data = await fetchData(request.signal);
      if (!request.signal.aborted) update({ status: "ready", data });
    } catch (error) {
      if (request.signal.aborted) return;
      const { message, retryable } = describeError(error);
      if (lastResult.status === "ready" && retryable && !revalidateAccess) {
        update({ ...lastResult, refreshError: message });
      } else {
        update({ status: "error", message });
      }
    } finally {
      if (active === request) active = undefined;
    }
  }

  function changeVisibility(visible: boolean) {
    if (revalidateAccess) {
      cancel();
      update({ status: "loading" });
    }
    if (visible) void load();
  }

  return { load, cancel, changeVisibility };
}
