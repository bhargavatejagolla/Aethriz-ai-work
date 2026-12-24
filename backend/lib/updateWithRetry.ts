/**
 * Read, change and save a record that two people can write at the same moment. `write` must save only
 * while the record is still at `expected`; otherwise the change is redone on the newer copy.
 */
export async function updateWithRetry<T>(
  read: () => Promise<{ value: T; version: string | null }>,
  change: (value: T) => T,
  write: (value: T, expected: string | null) => Promise<boolean>,
  attempts = 6
): Promise<T> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const { value, version } = await read();
    const next = change(value);
    if (await write(next, version)) return next;
  }
  throw new Error("The record kept changing. Please try again.");
}
