// guard.ts - Wraps repository calls so callers always receive an AppError on failure.
import { AppError } from '../utils/errors';

export async function guard<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (e) {
    throw e instanceof AppError ? e : new AppError('errors.database', e);
  }
}
