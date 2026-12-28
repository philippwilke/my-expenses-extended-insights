/** The server's own wording when it sent one, so a refusal says why rather than "failed". */
export function messageOf(cause: unknown, fallback: string): string {
  const data = (cause as { data?: { statusMessage?: string } }).data
  return data?.statusMessage ?? fallback
}
