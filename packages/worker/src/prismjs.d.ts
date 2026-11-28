declare module 'prismjs' {
  const prism: {
    languages: Record<string, object>;
    highlight: (code: string, grammar: object, language: string) => string;
  };

  export default prism;
}

declare module 'prismjs/components/prism-*.js';
