/**
 * A one-time key for a booking (20 Dec 2026). Sent again for the same booking —
 * a second press, or a retry after a lost reply — the server gives back the
 * order it already made instead of a second one. Changing the tickets, seats,
 * date or names makes it a new booking with a new key.
 */
export function bookingKeyFor(
  last: { current: { signature: string; key: string } | null },
  booking: unknown,
): string {
  const signature = JSON.stringify(booking);
  if (last.current?.signature !== signature) {
    last.current = { signature, key: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}` };
  }
  return last.current.key;
}
