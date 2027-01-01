const documentField = (field) => (field === 'id' ? '_id' : field);

const documentProjection = (fields, include = 1) =>
  Object.fromEntries(['id', ...fields].map((key) => [documentField(key), include]));

const fromDocument = ({ _id, objectId: _legacy, ...data }) => ({ ...data, id: _id.toString() });

// CloudBase and CSV keys are strings, including those imported from SQL.
const stringIdFilter = (value) => {
  if (!Array.isArray(value)) return value == null ? undefined : String(value);
  const [operator, operand] = value;
  return [operator, Array.isArray(operand) ? operand.map(String) : String(operand)];
};

module.exports = { documentField, documentProjection, fromDocument, stringIdFilter };
