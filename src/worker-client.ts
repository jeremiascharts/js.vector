export function workerJob<T>(
  data: Record<string, unknown>,
  stage: (s: string) => void = () => {},
) {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), {
    type: "module",
  });
  let rejectJob: (e: Error) => void;
  let timer: ReturnType<typeof setTimeout>;
  const finish = () => {
    clearTimeout(timer);
    worker.terminate();
  };
  const promise = new Promise<T>((resolve, reject) => {
    rejectJob = reject;
    worker.onmessage = (e) => {
      if (e.data.stage) {
        stage(e.data.stage);
        return;
      }
      finish();
      if (e.data.error) reject(new Error(e.data.error));
      else resolve(e.data.result);
    };
    worker.onerror = (e) => {
      finish();
      reject(new Error(e.message));
    };
    timer = setTimeout(() => {
      finish();
      reject(new Error("timeout"));
    }, 120000);
    worker.postMessage(
      { id: 1, ...data },
      data.pixels instanceof ArrayBuffer ? [data.pixels] : [],
    );
  });
  return {
    promise,
    cancel: () => {
      finish();
      rejectJob(new Error("cancelled"));
    },
  };
}
