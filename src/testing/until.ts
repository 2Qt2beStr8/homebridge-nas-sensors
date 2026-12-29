/** Waits until something is true. */
export async function until(check: () => boolean, what: string): Promise<void> {
  for (const end = Date.now() + 5_000; Date.now() < end; await new Promise(resolve => setTimeout(resolve, 5))) {
    if (check()) {
      return;
    }
  }
  throw new Error(`Timeout: ${what}`);
}
