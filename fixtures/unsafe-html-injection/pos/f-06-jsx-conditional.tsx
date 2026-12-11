export const F = ({ a, b, ok }: { a: string; b: string; ok: boolean }) => <div dangerouslySetInnerHTML={{ __html: ok ? a : b }} />;
