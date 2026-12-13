export { cn } from "cn"

/** The first `max` characters without cutting an emoji in half: half an emoji breaks the page's first render and saving. */
export const cut = (text: string, max: number) => text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "")
