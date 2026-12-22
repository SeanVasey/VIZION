/**
 * The type a result is read in, shared by the streaming view and the finished
 * one so the handoff between them never reflows a line.
 *
 * Prose is Reddit Sans at reading size. JetBrains Mono is kept for Reformat,
 * whose output is JSON, XML or Markdown and depends on its columns.
 */
export function resultTextClass(mono: boolean): string {
  return `whitespace-pre-wrap break-words ${
    mono
      ? "mono text-[0.9375rem] leading-[1.7]"
      : "font-body text-[1.125rem] leading-[1.65]"
  }`;
}
