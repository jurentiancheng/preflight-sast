export const C = (src: string) => <article dangerouslySetInnerHTML={{ __html: renderMarkdown(src) }} />;
