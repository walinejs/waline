import request from '../../utils/request.js';

const RELATIONSHIPS = [
  ['pid', 'Comment'],
  ['rid', 'Comment'],
  ['user_id', 'Users'],
];

const getMappedId = (map, id) =>
  id != null && map && Object.hasOwn(map, id) ? map[id] : undefined;

export const importRecord = async (table, record, preserveId) => {
  const existing =
    table === 'Users' && record.email
      ? await request(`user?email=${encodeURIComponent(record.email)}`)
      : undefined;
  const update = existing?.id != null;
  const body = Object.fromEntries(Object.entries(record).filter(([, value]) => value != null));

  // Third-party IDs are only used to reconnect replies. Existing users keep their local ID.
  if (update || !preserveId) delete body.id;
  if (table === 'Comment') {
    body.status ??= 'approved';
    for (const [field] of RELATIONSHIPS) Reflect.deleteProperty(body, field);
  }

  const response = await request({
    url: `db?table=${table}${update ? `&id=${encodeURIComponent(existing.id)}` : ''}`,
    method: update ? 'PUT' : 'POST',
    site_id: table === 'Users' ? undefined : record.site_id,
    body,
  });

  return response.id ?? existing?.id;
};

export const restoreCommentRelationships = async (comments, idMaps, onProgress) => {
  const updates = [];

  for (const comment of comments) {
    const id = getMappedId(idMaps.Comment, comment.id);
    if (id == null) continue;

    const body = {};
    for (const [field, table] of RELATIONSHIPS) {
      const mappedId = getMappedId(idMaps[table], comment[field]);
      // The initial insert omitted these fields, even if an ID did not change.
      if (mappedId != null) body[field] = mappedId;
    }

    if (Object.keys(body).length > 0) updates.push({ id, body, site_id: comment.site_id });
  }

  let completed = 0;
  for (const { id, body, site_id } of updates) {
    // oxlint-disable-next-line no-await-in-loop
    await request({
      url: `db?table=Comment&id=${encodeURIComponent(id)}`,
      method: 'PUT',
      ...(site_id === undefined ? {} : { site_id }),
      body,
    });
    completed += 1;
    onProgress(completed, updates.length);
  }
};
