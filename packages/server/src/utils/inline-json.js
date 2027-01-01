module.exports = (value) => JSON.stringify(value ?? null).replaceAll('<', String.raw`\u003c`);
