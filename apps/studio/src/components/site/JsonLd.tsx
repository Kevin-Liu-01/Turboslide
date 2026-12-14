/**
 * A page's structured data (schema.org JSON-LD) as a data block in the page. A data block is not
 * script the browser runs, so the policy's `script-src` does not apply to it and it carries no
 * nonce (a prerendered shell has none to give it; docs/REBUILD.md 4.3 item 13). `<` is written as
 * `<`, so no text of the data can close the script element. The origin can differ between
 * the build's prerender and a preview's client, so the text is not compared on hydration.
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll('<', '\\u003c') }}
    />
  );
}
