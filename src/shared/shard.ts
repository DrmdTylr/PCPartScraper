/** Which of 16 history files a product is in. */
export function shardOf(id: string): string {
  let h = 0
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return (h % 16).toString(16)
}
