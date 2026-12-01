// Browsers may block storage: preferences then last for the visit only.
export const saved = {
  get(name: string): string | null {
    try {
      return localStorage.getItem(name)
    } catch {
      return null
    }
  },
  set(name: string, value: string): void {
    try {
      localStorage.setItem(name, value)
    } catch {
      // nothing to do
    }
  },
}
