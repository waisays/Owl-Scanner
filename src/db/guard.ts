// guard.ts - Wraps repository calls so callers always receive an AppError on failure.
// In the browser preview, SQLite runs in a web worker that some browsers never answer
// (private windows, blocked storage); there every call also gives up after a timeout,
// so screens show an error instead of loading forever. Native calls are unchanged.
import { AppError } from '../utils/errors';
import { isWeb } from '../utils/runtime';

const WEB_QUERY_TIMEOUT_MS = 10000;

function withWebTimeout<T>(task: Promise<T>): Promise<T> {
  if (!isWeb) return task;
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Browser database did not answer')), WEB_QUERY_TIMEOUT_MS);
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export async function guard<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await withWebTimeout(task());
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.database', e);
  }
}
