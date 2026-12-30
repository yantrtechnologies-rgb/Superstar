/** Marks text kept in a constant for translation; the page still has to pass it to t(). */
export function msg<T extends string>(text: T): T {
  return text;
}
