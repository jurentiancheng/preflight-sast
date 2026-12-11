export const H = ({ html }: { html?: string }) => <div dangerouslySetInnerHTML={{ __html: html ?? '' }} />;
