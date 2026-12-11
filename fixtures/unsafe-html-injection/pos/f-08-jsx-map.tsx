export const G = (items: string[]) => <ul dangerouslySetInnerHTML={{ __html: items.map((i) => `<li>${i}</li>`).join('') }} />;
