export function addUniqueRowKeys(rows) {
  const occurrences = new Map();

  return rows.map((row) => {
    const keyBase = JSON.stringify([row.name, row.value]);
    const occurrence = occurrences.get(keyBase) || 0;
    occurrences.set(keyBase, occurrence + 1);
    return { ...row, key: `${keyBase}-${occurrence}` };
  });
}
