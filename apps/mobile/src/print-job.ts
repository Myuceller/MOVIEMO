interface PrintJob {
  id: number;
  status: "idle" | "printing" | "done";
}

type PrintAction = { type: "start" } | { type: "reset" } | { type: "complete"; id: number };

export const initialPrintJob: PrintJob = { id: 0, status: "idle" };

// 연속 탭은 한 작업으로 처리한다. 용지와 포스터가 모두 준비된 작업만 완료할 수 있다.
export function updatePrintJob(job: PrintJob, action: PrintAction): PrintJob {
  switch (action.type) {
    case "start":
      if (job.status === "printing") return job;
      return { id: job.id + 1, status: "printing" };
    case "complete":
      if (job.status !== "printing" || action.id !== job.id) return job;
      return { ...job, status: "done" };
    case "reset":
      return { ...job, status: "idle" };
  }
}

export function printDurationMs(reduceMotion: boolean) {
  return reduceMotion ? 60 : 2900;
}
