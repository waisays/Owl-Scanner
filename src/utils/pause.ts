// pause.ts - Lets the screen redraw between two pieces of heavy work.
export const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));
