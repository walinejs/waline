import prism from 'prismjs';

// Prism components expect the global created by Prism in Node and browsers.
const { Prism } = Object.assign(globalThis, { Prism: prism });

export default Prism;
